// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaryonFactory} from "../src/BaryonFactory.sol";
import {BaryonVault} from "../src/BaryonVault.sol";
import {TickMath} from "../src/lib/TickMath.sol";
import {MockERC20, MockPool, MockV3Factory, MockRouter} from "./Mocks.sol";

/// Plays the executor, the owner, a stranger and the clock in random order against one vault.
/// Every call it makes is one a real actor could make; ghosts record what should be true.
contract Handler is Test {
    BaryonVault public vault;
    MockERC20 public usd;
    MockERC20 public nvda;
    MockPool public pool;
    MockRouter public router;
    address public owner;
    address public executor;
    address public treasury;
    address public stranger;

    uint256 public ghostFees; // USDG the treasury should hold
    uint256 public ghostWithdrawnUsd; // USDG the owner took out
    uint256 public ghostWithdrawnStock;
    uint256 public ghostLargestTrade; // biggest single usdValue the vault let through
    uint256 public ghostDaySpend; // what the vault let through on the current day
    uint64 public ghostDay;
    uint256 public breaches; // a call that should have failed and did not, or a failure that moved funds
    uint256 public trades;
    uint256 public honestBuys; // honest buys tried while the vault held USDG

    constructor(BaryonVault v, MockERC20 u, MockERC20 n, MockPool p, MockRouter r, address o, address e, address t) {
        vault = v;
        usd = u;
        nvda = n;
        pool = p;
        router = r;
        owner = o;
        executor = e;
        treasury = t;
        stranger = makeAddr("stranger");
    }

    function _fair(address tokenIn, address tokenOut, uint256 amount) internal view returns (uint256) {
        return TickMath.quoteAtTick(pool.tick(), uint128(amount), tokenIn, tokenOut);
    }

    /// The executor trades: any size, any side, a minOut anywhere from inside to outside the band.
    function trade(bool buy, uint256 amount, uint256 slipBps, uint256 routerSlip, bool saver) external {
        (uint128 maxTrade,, uint16 band) = vault.limits();
        uint256 bal = buy ? usd.balanceOf(address(vault)) : nvda.balanceOf(address(vault));
        if (bal == 0) return;
        // three in four tries are honest trades inside the rules; the fourth pushes on a limit
        bool honest = uint256(keccak256(abi.encode(amount, slipBps))) % 4 != 0;
        if (honest) {
            amount = bound(amount, 1, buy ? (maxTrade < bal ? maxTrade : bal) : bal);
            slipBps = bound(slipBps, 0, band);
            routerSlip = bound(routerSlip, 0, slipBps);
        } else {
            amount = bound(amount, 1, buy ? (maxTrade * 2 > bal ? bal : maxTrade * 2) : bal); // over the size cap
            slipBps = bound(slipBps, 0, band * 2); // outside the band
            routerSlip = bound(routerSlip, 0, 150); // a bad fill
        }
        router.setSlip(uint16(routerSlip));
        if (honest && buy) honestBuys++;

        uint256 swapIn = buy ? amount - (amount * vault.feeBps()) / 10_000 : amount;
        uint256 fair = _fair(buy ? address(usd) : address(nvda), buy ? address(nvda) : address(usd), swapIn);
        uint256 minOut = (fair * (10_000 - slipBps)) / 10_000;

        uint256 usdBefore = usd.balanceOf(address(vault));
        uint256 stockBefore = nvda.balanceOf(address(vault));
        uint256 tBefore = usd.balanceOf(treasury);
        uint256 spentBefore = vault.day() == uint64(block.timestamp / 1 days) ? vault.spentToday() : 0;

        vm.prank(executor);
        try vault.trade(address(nvda), buy, amount, minOut, saver ? 3 : 2, bytes32(amount)) {
            trades++;
            uint256 value = vault.spentToday() - spentBefore;
            if (value > ghostLargestTrade) ghostLargestTrade = value;
            uint64 today = uint64(block.timestamp / 1 days);
            if (today != ghostDay) {
                ghostDay = today;
                ghostDaySpend = 0;
            }
            ghostDaySpend += value;
            ghostFees += usd.balanceOf(treasury) - tBefore;
            // a minOut under the band's floor (the contract's own integer floor) must never pass
            if (minOut == 0 || minOut < (fair * (10_000 - band)) / 10_000) breaches++;
        } catch {
            // a refused trade leaves every balance as it was
            if (usd.balanceOf(address(vault)) != usdBefore || nvda.balanceOf(address(vault)) != stockBefore) {
                breaches++;
            }
            if (usd.balanceOf(treasury) != tBefore) breaches++;
        }
    }

    /// The owner takes some funds out to themselves.
    function ownerWithdraw(bool stock, uint256 amount) external {
        MockERC20 t = stock ? nvda : usd;
        uint256 bal = t.balanceOf(address(vault));
        if (bal == 0) return;
        amount = bound(amount, 1, bal / 2 + 1); // never empties it, so runs keep trading
        vm.prank(owner);
        vault.withdraw(address(t), amount, owner);
        if (stock) ghostWithdrawnStock += amount;
        else ghostWithdrawnUsd += amount;
    }

    /// Someone who is not the owner tries to take funds or change the rules: it must always fail.
    function strangerAttempts(uint256 which, uint256 amount) external {
        address who = which % 2 == 0 ? stranger : executor;
        vm.startPrank(who);
        uint256 k = which % 5;
        bool ok;
        if (k == 0) {
            (ok,) =
                address(vault).call(abi.encodeCall(BaryonVault.withdraw, (address(usd), bound(amount, 1, 1e12), who)));
        } else if (k == 1) {
            (ok,) = address(vault).call(abi.encodeCall(BaryonVault.setExecutor, (who)));
        } else if (k == 2) {
            (ok,) = address(vault)
                .call(
                    abi.encodeCall(
                        BaryonVault.setLimits,
                        (BaryonVault.Limits({
                                maxTrade: type(uint128).max / 2, dailyCap: type(uint128).max / 2, maxSlippageBps: 500
                            }))
                    )
                );
        } else if (k == 3) {
            (ok,) = address(vault).call(abi.encodeCall(BaryonVault.transferOwnership, (who)));
        } else {
            (ok,) = address(vault).call(abi.encodeCall(BaryonVault.setMarket, (address(usd), 500)));
        }
        vm.stopPrank();
        if (ok) breaches++;
        // and a stranger can never trade
        vm.prank(stranger);
        (ok,) = address(vault).call(abi.encodeCall(BaryonVault.trade, (address(nvda), true, 1e6, 1, 2, bytes32(0))));
        if (ok) breaches++;
    }

    /// Time passes: minutes to a couple of days.
    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 60, 2 days));
    }

    /// The pool price drifts.
    function movePrice(int256 delta) external {
        int24 t = pool.tick();
        int256 next = int256(t) + bound(delta, -400, 400);
        pool.setTick(int24(next));
    }
}

contract VaultInvariantTest is Test {
    Handler public handler;
    BaryonVault vault;
    MockERC20 usd;
    MockERC20 nvda;
    address treasury = makeAddr("treasury");
    address executor = makeAddr("executor");
    address alice = makeAddr("alice");
    uint128 constant MAX_TRADE = 500e6;
    uint128 constant DAILY = 1_000e6;

    function setUp() public {
        vm.warp(1_800_000_000);
        usd = new MockERC20("USDG", 6);
        nvda = new MockERC20("NVDA", 18);
        MockPool pool = new MockPool();
        pool.setTick(address(nvda) < address(usd) ? int24(-224_400) : int24(224_400));
        MockV3Factory v3 = new MockV3Factory();
        v3.setPool(address(usd), address(nvda), 500, address(pool));
        MockRouter router = new MockRouter(pool);
        BaryonFactory factory =
            new BaryonFactory(address(usd), address(router), address(v3), makeAddr("admin"), treasury, executor, 20);

        address[] memory t = new address[](1);
        uint24[] memory f = new uint24[](1);
        t[0] = address(nvda);
        f[0] = 500;
        vm.prank(alice);
        vault = BaryonVault(
            factory.openVault(
                BaryonVault.Limits({maxTrade: MAX_TRADE, dailyCap: DAILY, maxSlippageBps: 100}), t, f, true
            )
        );
        usd.mint(address(vault), 20_000e6);

        handler = new Handler(vault, usd, nvda, pool, router, alice, executor, treasury);
        targetContract(address(handler));
    }

    /// No call the executor makes passes a trade bigger than the owner's size limit.
    function invariant_noTradeOverSizeLimit() public view {
        assertLe(handler.ghostLargestTrade(), MAX_TRADE);
    }

    /// Within one UTC day the vault never lets more than the daily budget through.
    function invariant_dailyBudgetHolds() public view {
        assertLe(handler.ghostDaySpend(), DAILY);
        assertLe(vault.spentToday(), DAILY);
    }

    /// Funds leave the vault only to the owner (withdrawals) and the treasury (the stated fee).
    function invariant_fundsGoOnlyToOwnerAndFee() public view {
        assertEq(usd.balanceOf(treasury), handler.ghostFees());
        assertEq(usd.balanceOf(alice), handler.ghostWithdrawnUsd());
        assertEq(nvda.balanceOf(alice), handler.ghostWithdrawnStock());
        assertEq(usd.balanceOf(executor), 0);
        assertEq(nvda.balanceOf(executor), 0);
        assertEq(nvda.balanceOf(treasury), 0);
        assertEq(usd.balanceOf(handler.stranger()), 0);
    }

    /// The owner, the agents' key and the rules stay as the owner set them.
    function invariant_controlStaysWithOwner() public view {
        assertEq(vault.owner(), alice);
        assertEq(vault.pendingOwner(), address(0));
        assertEq(vault.executor(), executor);
        (uint128 maxTrade, uint128 daily, uint16 band) = vault.limits();
        assertEq(maxTrade, MAX_TRADE);
        assertEq(daily, DAILY);
        assertEq(band, 100);
        assertEq(vault.marketFee(address(usd)), 0);
    }

    /// Nothing that should be refused got through, and no refused call moved funds.
    function invariant_noBreaches() public view {
        assertEq(handler.breaches(), 0);
    }

    /// An honest buy inside the limits always goes through, so the invariants above are
    /// tested against filled trades, not only against refusals.
    function afterInvariant() public view {
        if (handler.honestBuys() > 0) assertGt(handler.trades(), 0);
    }

    /// The fee is exactly what the vault states, never more.
    function invariant_feeIsTwentyBps() public view {
        assertEq(vault.feeBps(), 20);
    }
}
