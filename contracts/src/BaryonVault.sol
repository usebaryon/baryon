// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20, ISwapRouter02, IUniswapV3Factory, IUniswapV3Pool} from "./Interfaces.sol";
import {TickMath} from "./lib/TickMath.sol";

/// @title BaryonVault
/// @notice A personal vault for tokenized stocks on Robinhood Chain. The owner keeps custody.
///         The executor (the Baryon agents) may only swap between USDG and the stocks the owner
///         allowed, inside the vault, within a per-trade size, a daily budget and a price band
///         around the pool's 30-minute average price. Only the owner can move funds out.
contract BaryonVault {
    // ------------------------------------------------------------------ constants

    uint8 public constant ROLE_TRADER = 2;
    uint8 public constant ROLE_SAVER = 3;
    uint16 public constant MAX_FEE_BPS = 50; // 0.50 %
    uint16 public constant MAX_SLIPPAGE_BPS = 500; // 5 %
    uint32 public constant TWAP_WINDOW = 1800; // 30 minutes

    // ------------------------------------------------------------------ immutables (shared by every clone)

    address public immutable factory;
    address public immutable usd; // USDG on Robinhood Chain
    address public immutable router; // Uniswap SwapRouter02
    address public immutable v3Factory; // Uniswap v3 factory

    // ------------------------------------------------------------------ storage

    struct Limits {
        uint128 maxTrade; // largest single trade, in USDG units (6 decimals)
        uint128 dailyCap; // total trading per UTC day, in USDG units
        uint16 maxSlippageBps; // allowed distance from the 30-minute average price
    }

    bool public initialized;
    address public owner;
    address public pendingOwner;
    address public executor;
    address public treasury;
    uint16 public feeBps;

    Limits public limits;
    uint64 public day;
    uint128 public spentToday;

    mapping(address token => uint24 poolFee) public marketFee; // 0 means not allowed
    mapping(address token => bool) private listed;
    address[] private marketList;

    uint256 private locked = 1;

    // ------------------------------------------------------------------ events

    event Initialized(address indexed owner, address executor, address treasury, uint16 feeBps);
    event ExecutorSet(address indexed executor);
    event LimitsSet(uint128 maxTrade, uint128 dailyCap, uint16 maxSlippageBps);
    event MarketSet(address indexed token, uint24 poolFee);
    event Traded(
        uint8 indexed role,
        address indexed token,
        bool buy,
        uint256 amountIn,
        uint256 amountOut,
        uint256 usdValue,
        uint256 fee,
        bytes32 memo
    );
    event Withdrawn(address indexed token, uint256 amount, address indexed to);
    event OwnershipTransferStarted(address indexed from, address indexed to);
    event OwnershipTransferred(address indexed from, address indexed to);

    // ------------------------------------------------------------------ errors

    error NotFactory();
    error NotOwner();
    error NotExecutor();
    error AlreadyInitialized();
    error BadLimits();
    error BadMarket();
    error MarketClosed();
    error BadRole();
    error ZeroAmount();
    error OverTradeSize();
    error OverDailyCap();
    error MinOutTooLow();
    error ShortReceipt();
    error TransferFailed();
    error Reentrancy();

    // ------------------------------------------------------------------ modifiers

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (locked != 1) revert Reentrancy();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(address usd_, address router_, address v3Factory_) {
        factory = msg.sender;
        usd = usd_;
        router = router_;
        v3Factory = v3Factory_;
        initialized = true; // the implementation itself can never be initialized
    }

    // ------------------------------------------------------------------ setup

    function initialize(
        address owner_,
        address executor_,
        address treasury_,
        uint16 feeBps_,
        Limits calldata limits_,
        address[] calldata tokens,
        uint24[] calldata poolFees
    ) external {
        if (msg.sender != factory) revert NotFactory();
        if (initialized) revert AlreadyInitialized();
        if (feeBps_ > MAX_FEE_BPS || tokens.length != poolFees.length) revert BadLimits();
        initialized = true;
        locked = 1;
        owner = owner_;
        executor = executor_;
        treasury = treasury_;
        feeBps = feeBps_;
        _setLimits(limits_);
        for (uint256 i; i < tokens.length; ++i) {
            _setMarket(tokens[i], poolFees[i]);
        }
        emit Initialized(owner_, executor_, treasury_, feeBps_);
        emit ExecutorSet(executor_);
    }

    // ------------------------------------------------------------------ owner controls

    /// @notice Turn the agents on (set the executor) or off (address(0)).
    function setExecutor(address executor_) external onlyOwner {
        executor = executor_;
        emit ExecutorSet(executor_);
    }

    function setLimits(Limits calldata limits_) external onlyOwner {
        _setLimits(limits_);
    }

    /// @notice Allow a stock (poolFee = its Uniswap v3 USDG pool fee tier) or close it (poolFee = 0).
    function setMarket(address token, uint24 poolFee) external onlyOwner {
        _setMarket(token, poolFee);
    }

    function withdraw(address token, uint256 amount, address to) external onlyOwner nonReentrant {
        _transfer(token, to, amount);
        emit Withdrawn(token, amount, to);
    }

    function transferOwnership(address to) external onlyOwner {
        pendingOwner = to;
        emit OwnershipTransferStarted(owner, to);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    // ------------------------------------------------------------------ agents

    /// @notice Swap inside the vault. Buy = USDG -> stock, sell = stock -> USDG.
    /// @param minOut the least the agent accepts; must sit inside the owner's price band.
    /// @param memo hash of the agent's written reason, published off-chain.
    function trade(address token, bool buy, uint256 amountIn, uint256 minOut, uint8 role, bytes32 memo)
        external
        nonReentrant
        returns (uint256 received)
    {
        if (msg.sender != executor || executor == address(0)) revert NotExecutor();
        if (role != ROLE_TRADER && role != ROLE_SAVER) revert BadRole();
        if (amountIn == 0 || amountIn > type(uint128).max) revert ZeroAmount();
        uint24 poolFee = marketFee[token];
        if (poolFee == 0) revert MarketClosed();

        address pool = IUniswapV3Factory(v3Factory).getPool(usd, token, poolFee);
        (address tokenIn, address tokenOut) = buy ? (usd, token) : (token, usd);

        uint256 fee = buy ? (amountIn * feeBps) / 10_000 : 0;
        uint256 swapIn = amountIn - fee;
        uint256 fair = _twapQuote(pool, tokenIn, tokenOut, swapIn);
        uint256 usdValue = buy ? amountIn : fair;

        Limits memory l = limits;
        if (usdValue > l.maxTrade) revert OverTradeSize();
        uint64 today = uint64(block.timestamp / 1 days);
        if (today != day) {
            day = today;
            spentToday = 0;
        }
        if (uint256(spentToday) + usdValue > l.dailyCap) revert OverDailyCap();
        spentToday += uint128(usdValue);

        if (minOut == 0 || minOut < (fair * (10_000 - l.maxSlippageBps)) / 10_000) revert MinOutTooLow();

        if (fee > 0) _transfer(usd, treasury, fee);

        uint256 before = IERC20(tokenOut).balanceOf(address(this));
        _approve(tokenIn, router, swapIn);
        ISwapRouter02(router).exactInputSingle(
            ISwapRouter02.ExactInputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: poolFee,
                recipient: address(this),
                amountIn: swapIn,
                amountOutMinimum: minOut,
                sqrtPriceLimitX96: 0
            })
        );
        _approve(tokenIn, router, 0);
        received = IERC20(tokenOut).balanceOf(address(this)) - before;
        if (received < minOut) revert ShortReceipt();

        if (!buy) {
            fee = (received * feeBps) / 10_000;
            if (fee > 0) _transfer(usd, treasury, fee);
        }

        emit Traded(role, token, buy, amountIn, received, usdValue, fee, memo);
    }

    // ------------------------------------------------------------------ views

    function markets() external view returns (address[] memory tokens, uint24[] memory poolFees) {
        uint256 n;
        for (uint256 i; i < marketList.length; ++i) {
            if (marketFee[marketList[i]] != 0) ++n;
        }
        tokens = new address[](n);
        poolFees = new uint24[](n);
        uint256 j;
        for (uint256 i; i < marketList.length; ++i) {
            address t = marketList[i];
            if (marketFee[t] != 0) {
                tokens[j] = t;
                poolFees[j] = marketFee[t];
                ++j;
            }
        }
    }

    /// @notice USDG value of `amount` of `token` at the pool's 30-minute average price.
    function fairValue(address token, uint256 amount) external view returns (uint256) {
        uint24 poolFee = marketFee[token];
        if (poolFee == 0) revert MarketClosed();
        address pool = IUniswapV3Factory(v3Factory).getPool(usd, token, poolFee);
        return _twapQuote(pool, token, usd, amount);
    }

    /// @notice What the executor may still trade today, in USDG units.
    function remainingToday() external view returns (uint256) {
        uint64 today = uint64(block.timestamp / 1 days);
        uint128 spent = today == day ? spentToday : 0;
        return limits.dailyCap > spent ? limits.dailyCap - spent : 0;
    }

    // ------------------------------------------------------------------ internals

    function _setLimits(Limits calldata l) internal {
        if (l.maxSlippageBps == 0 || l.maxSlippageBps > MAX_SLIPPAGE_BPS || l.maxTrade > l.dailyCap) {
            revert BadLimits();
        }
        limits = l;
        emit LimitsSet(l.maxTrade, l.dailyCap, l.maxSlippageBps);
    }

    function _setMarket(address token, uint24 poolFee) internal {
        if (token == usd || token == address(0)) revert BadMarket();
        if (poolFee != 0 && IUniswapV3Factory(v3Factory).getPool(usd, token, poolFee) == address(0)) {
            revert BadMarket();
        }
        marketFee[token] = poolFee;
        if (!listed[token]) {
            listed[token] = true;
            marketList.push(token);
        }
        emit MarketSet(token, poolFee);
    }

    function _twapQuote(address pool, address tokenIn, address tokenOut, uint256 amount)
        internal
        view
        returns (uint256)
    {
        uint32[] memory ago = new uint32[](2);
        ago[0] = TWAP_WINDOW;
        (int56[] memory cumulatives,) = IUniswapV3Pool(pool).observe(ago);
        int56 delta = cumulatives[1] - cumulatives[0];
        int56 window = int56(uint56(TWAP_WINDOW));
        int24 meanTick = int24(delta / window);
        if (delta < 0 && delta % window != 0) meanTick--;
        return TickMath.quoteAtTick(meanTick, uint128(amount), tokenIn, tokenOut);
    }

    function _transfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _approve(address token, address spender, uint256 amount) internal {
        (bool ok, bytes memory data) = token.call(abi.encodeCall(IERC20.approve, (spender, amount)));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }
}
