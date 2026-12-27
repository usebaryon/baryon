// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {BaryonFactory} from "../src/BaryonFactory.sol";
import {BaryonVault} from "../src/BaryonVault.sol";
import {IERC20} from "../src/Interfaces.sol";

interface IQuoterV2 {
    struct QuoteExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint256 amountIn;
        uint24 fee;
        uint160 sqrtPriceLimitX96;
    }

    function quoteExactInputSingle(QuoteExactInputSingleParams memory params)
        external
        returns (uint256 amountOut, uint160, uint32, uint256);
}

/// Runs against a fork of Robinhood Chain mainnet:
///   ROBINHOOD_RPC_URL=https://robinhood.drpc.org forge test --match-contract Fork -vv
contract ForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant ROUTER = 0xCaf681a66D020601342297493863E78C959E5cb2;
    address constant V3_FACTORY = 0x1f7d7550B1b028f7571E69A784071F0205FD2EfA;
    address constant QUOTER = 0x33e885eD0Ec9bF04EcfB19341582aADCb4c8A9E7;

    address constant NVDA = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;
    address constant NVDA_POOL = 0xd4EB21209C4D6093f80B5b84f5C45cc093EA14a3;
    address constant TSLA = 0x322F0929c4625eD5bAd873c95208D54E1c003b2d;
    uint24 constant NVDA_FEE = 500;
    uint24 constant TSLA_FEE = 3000;

    BaryonFactory factory;
    BaryonVault vault;
    address alice = makeAddr("alice");
    address executor = makeAddr("executor");
    address treasury = makeAddr("treasury");

    function setUp() public {
        string memory rpc = vm.envOr("ROBINHOOD_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        factory = new BaryonFactory(USDG, ROUTER, V3_FACTORY, address(this), treasury, executor, 20);

        address[] memory t = new address[](2);
        uint24[] memory f = new uint24[](2);
        (t[0], f[0]) = (NVDA, NVDA_FEE);
        (t[1], f[1]) = (TSLA, TSLA_FEE);
        vm.prank(alice);
        vault = BaryonVault(
            factory.openVault(BaryonVault.Limits({maxTrade: 1_000e6, dailyCap: 5_000e6, maxSlippageBps: 150}), t, f, true)
        );

        // fund the vault with real USDG taken from the NVDA pool's balance
        vm.prank(NVDA_POOL);
        IERC20(USDG).transfer(address(vault), 2_000e6);
    }

    function _quote(address tokenIn, address tokenOut, uint256 amountIn, uint24 fee) internal returns (uint256 out) {
        (out,,,) = IQuoterV2(QUOTER).quoteExactInputSingle(
            IQuoterV2.QuoteExactInputSingleParams(tokenIn, tokenOut, amountIn, fee, 0)
        );
    }

    function test_fork_twapMatchesLiveQuote() public {
        uint256 fair = vault.fairValue(NVDA, 1e18);
        uint256 live = _quote(NVDA, USDG, 1e16, NVDA_FEE) * 100; // small size, little price impact
        console2.log("NVDA 30-min average (USDG, 6dp):", fair);
        console2.log("NVDA live quote      (USDG, 6dp):", live);
        assertApproxEqRel(fair, live, 0.03e18);
    }

    function test_fork_buyAndSellNvda() public {
        uint256 amountIn = 200e6;
        uint256 swapIn = amountIn - (amountIn * 20) / 10_000;
        uint256 quoted = _quote(USDG, NVDA, swapIn, NVDA_FEE);

        vm.prank(executor);
        uint256 got = vault.trade(NVDA, true, amountIn, (quoted * 995) / 1000, 3, keccak256("saver: weekly NVDA"));
        console2.log("bought NVDA (wei):", got);
        assertEq(IERC20(NVDA).balanceOf(address(vault)), got);
        assertEq(IERC20(USDG).balanceOf(treasury), amountIn - swapIn);

        uint256 back = _quote(NVDA, USDG, got, NVDA_FEE);
        vm.prank(executor);
        uint256 usdBack = vault.trade(NVDA, false, got, (back * 995) / 1000, 2, keccak256("trader: take profit"));
        console2.log("sold back for USDG (6dp):", usdBack);
        assertEq(IERC20(NVDA).balanceOf(address(vault)), 0);
        assertGt(usdBack, (amountIn * 98) / 100);
    }

    function test_fork_tslaOnThirtyBpsPool() public {
        uint256 quoted = _quote(USDG, TSLA, 100e6 - 0.2e6, TSLA_FEE);
        vm.prank(executor);
        uint256 got = vault.trade(TSLA, true, 100e6, (quoted * 995) / 1000, 2, bytes32(0));
        assertGt(got, 0);
        assertEq(IERC20(TSLA).balanceOf(address(vault)), got);
    }

    function test_fork_ownerWithdrawsEverything() public {
        vm.prank(alice);
        vault.withdraw(USDG, 2_000e6, alice);
        assertEq(IERC20(USDG).balanceOf(alice), 2_000e6);
    }
}
