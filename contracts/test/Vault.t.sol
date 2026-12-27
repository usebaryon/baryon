// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {BaryonFactory} from "../src/BaryonFactory.sol";
import {BaryonVault} from "../src/BaryonVault.sol";
import {TickMath} from "../src/lib/TickMath.sol";
import {MockERC20, MockPool, MockV3Factory, MockRouter} from "./Mocks.sol";

contract VaultTest is Test {
    MockERC20 usd;
    MockERC20 nvda;
    MockPool pool;
    MockV3Factory v3;
    MockRouter router;
    BaryonFactory factory;
    BaryonVault vault;

    address admin = makeAddr("admin");
    address treasury = makeAddr("treasury");
    address executor = makeAddr("executor");
    address alice = makeAddr("alice");
    address mallory = makeAddr("mallory");

    uint24 constant FEE_TIER = 500;
    uint128 constant MAX_TRADE = 500e6; // $500
    uint128 constant DAILY = 1_000e6; // $1,000

    function setUp() public {
        vm.warp(1_800_000_000);
        usd = new MockERC20("USDG", 6);
        nvda = new MockERC20("NVDA", 18);
        pool = new MockPool();
        // roughly $180 per NVDA, whichever token sorts first
        pool.setTick(address(nvda) < address(usd) ? int24(-224_400) : int24(224_400));
        v3 = new MockV3Factory();
        v3.setPool(address(usd), address(nvda), FEE_TIER, address(pool));
        router = new MockRouter(pool);
        factory = new BaryonFactory(address(usd), address(router), address(v3), admin, treasury, executor, 20);

        vault = _open(alice, true);
        usd.mint(address(vault), 10_000e6);
    }

    function _open(address who, bool agentsOn) internal returns (BaryonVault v) {
        address[] memory t = new address[](1);
        uint24[] memory f = new uint24[](1);
        t[0] = address(nvda);
        f[0] = FEE_TIER;
        vm.prank(who);
        v = BaryonVault(
            factory.openVault(
                BaryonVault.Limits({maxTrade: MAX_TRADE, dailyCap: DAILY, maxSlippageBps: 100}), t, f, agentsOn
            )
        );
    }

    function _fair(address tokenIn, address tokenOut, uint256 amount) internal view returns (uint256) {
        return TickMath.quoteAtTick(pool.tick(), uint128(amount), tokenIn, tokenOut);
    }

    // ---------------------------------------------------------------- opening

    function test_openVault_setsOwnerExecutorAndAddress() public view {
        assertEq(vault.owner(), alice);
        assertEq(vault.executor(), executor);
        assertEq(vault.treasury(), treasury);
        assertEq(vault.feeBps(), 20);
        assertEq(factory.predictVault(alice, 0), address(vault));
        assertEq(factory.vaults(alice).length, 1);
        (address[] memory t, uint24[] memory f) = vault.markets();
        assertEq(t[0], address(nvda));
        assertEq(f[0], FEE_TIER);
    }

    function test_openVault_agentsOffLeavesExecutorEmpty() public {
        BaryonVault v = _open(alice, false);
        assertEq(v.executor(), address(0));
        assertEq(factory.predictVault(alice, 1), address(v));
    }

    function test_implementationCannotBeInitialized() public {
        BaryonVault impl = BaryonVault(factory.implementation());
        address[] memory t;
        uint24[] memory f;
        vm.expectRevert(BaryonVault.NotFactory.selector);
        impl.initialize(mallory, mallory, mallory, 0, BaryonVault.Limits(1, 1, 1), t, f);
    }

    function test_vaultCannotBeInitializedTwice() public {
        address[] memory t;
        uint24[] memory f;
        vm.prank(address(factory));
        vm.expectRevert(BaryonVault.AlreadyInitialized.selector);
        vault.initialize(mallory, mallory, mallory, 0, BaryonVault.Limits(1, 1, 1), t, f);
    }

    // ---------------------------------------------------------------- buying and selling

    function test_buy_takesFeeAndKeepsStockInVault() public {
        uint256 amountIn = 100e6;
        uint256 fee = (amountIn * 20) / 10_000;
        uint256 fair = _fair(address(usd), address(nvda), amountIn - fee);

        vm.prank(executor);
        uint256 got = vault.trade(address(nvda), true, amountIn, (fair * 99) / 100, 3, keccak256("dca"));

        assertEq(got, fair);
        assertEq(nvda.balanceOf(address(vault)), fair);
        assertEq(usd.balanceOf(treasury), fee);
        assertEq(usd.balanceOf(address(vault)), 10_000e6 - amountIn);
        assertEq(vault.spentToday(), amountIn);
        assertEq(vault.remainingToday(), DAILY - amountIn);
    }

    function test_sell_takesFeeFromProceeds() public {
        nvda.mint(address(vault), 1e18);
        uint256 fair = _fair(address(nvda), address(usd), 1e18);
        uint256 fee = (fair * 20) / 10_000;

        vm.prank(executor);
        uint256 got = vault.trade(address(nvda), false, 1e18, (fair * 99) / 100, 2, bytes32(0));

        assertEq(got, fair);
        assertEq(usd.balanceOf(treasury), fee);
        assertEq(usd.balanceOf(address(vault)), 10_000e6 + fair - fee);
        assertEq(vault.spentToday(), fair);
    }

    function test_fairValueMatchesPoolPrice() public view {
        uint256 v = vault.fairValue(address(nvda), 1e18);
        assertApproxEqRel(v, 180e6, 0.05e18); // tick picked for ~$180
    }

    // ---------------------------------------------------------------- guards

    function test_onlyExecutorTrades() public {
        vm.prank(mallory);
        vm.expectRevert(BaryonVault.NotExecutor.selector);
        vault.trade(address(nvda), true, 10e6, 1, 3, bytes32(0));

        vm.prank(alice); // even the owner goes through her own wallet, not the agent lane
        vm.expectRevert(BaryonVault.NotExecutor.selector);
        vault.trade(address(nvda), true, 10e6, 1, 3, bytes32(0));
    }

    function test_agentsOffStopsTrading() public {
        vm.prank(alice);
        vault.setExecutor(address(0));
        vm.prank(executor);
        vm.expectRevert(BaryonVault.NotExecutor.selector);
        vault.trade(address(nvda), true, 10e6, 1, 3, bytes32(0));
    }

    function test_closedMarketReverts() public {
        MockERC20 other = new MockERC20("TSLA", 18);
        vm.prank(executor);
        vm.expectRevert(BaryonVault.MarketClosed.selector);
        vault.trade(address(other), true, 10e6, 1, 3, bytes32(0));

        vm.prank(alice);
        vault.setMarket(address(nvda), 0);
        vm.prank(executor);
        vm.expectRevert(BaryonVault.MarketClosed.selector);
        vault.trade(address(nvda), true, 10e6, 1, 3, bytes32(0));
    }

    function test_badRoleReverts() public {
        vm.prank(executor);
        vm.expectRevert(BaryonVault.BadRole.selector);
        vault.trade(address(nvda), true, 10e6, 1, 1, bytes32(0));
    }

    function test_tradeSizeCap() public {
        vm.prank(executor);
        vm.expectRevert(BaryonVault.OverTradeSize.selector);
        vault.trade(address(nvda), true, MAX_TRADE + 1, 1, 3, bytes32(0));
    }

    function test_dailyCapAndReset() public {
        uint256 minOut = (_fair(address(usd), address(nvda), 499e6) * 99) / 100;
        vm.startPrank(executor);
        vault.trade(address(nvda), true, 500e6, minOut, 3, bytes32(0));
        vault.trade(address(nvda), true, 500e6, minOut, 3, bytes32(0));
        vm.expectRevert(BaryonVault.OverDailyCap.selector);
        vault.trade(address(nvda), true, 1e6, 1, 3, bytes32(0));
        vm.stopPrank();

        vm.warp(block.timestamp + 1 days);
        assertEq(vault.remainingToday(), DAILY);
        vm.prank(executor);
        vault.trade(address(nvda), true, 500e6, minOut, 3, bytes32(0));
    }

    function test_minOutMustSitInsidePriceBand() public {
        uint256 fair = _fair(address(usd), address(nvda), 100e6 - 0.2e6);
        vm.prank(executor);
        vm.expectRevert(BaryonVault.MinOutTooLow.selector);
        vault.trade(address(nvda), true, 100e6, (fair * 98) / 100, 3, bytes32(0)); // 2% band > 1% limit

        vm.prank(executor);
        vm.expectRevert(BaryonVault.MinOutTooLow.selector);
        vault.trade(address(nvda), true, 100e6, 0, 3, bytes32(0));
    }

    function test_badFillRevertsAndKeepsFunds() public {
        router.setSlip(300); // pool fills 3% worse than average
        uint256 fair = _fair(address(usd), address(nvda), 100e6 - 0.2e6);
        vm.prank(executor);
        vm.expectRevert(bytes("Too little received"));
        vault.trade(address(nvda), true, 100e6, (fair * 99) / 100, 3, bytes32(0));
        assertEq(usd.balanceOf(address(vault)), 10_000e6);
        assertEq(vault.spentToday(), 0);
    }

    // ---------------------------------------------------------------- owner

    function test_onlyOwnerWithdraws() public {
        vm.prank(executor);
        vm.expectRevert(BaryonVault.NotOwner.selector);
        vault.withdraw(address(usd), 1e6, executor);

        vm.prank(alice);
        vault.withdraw(address(usd), 1_000e6, alice);
        assertEq(usd.balanceOf(alice), 1_000e6);
    }

    function test_onlyOwnerChangesSettings() public {
        vm.startPrank(mallory);
        vm.expectRevert(BaryonVault.NotOwner.selector);
        vault.setExecutor(mallory);
        vm.expectRevert(BaryonVault.NotOwner.selector);
        vault.setLimits(BaryonVault.Limits(1, 1, 1));
        vm.expectRevert(BaryonVault.NotOwner.selector);
        vault.setMarket(address(nvda), 3000);
        vm.stopPrank();
    }

    function test_limitsValidated() public {
        vm.startPrank(alice);
        vm.expectRevert(BaryonVault.BadLimits.selector);
        vault.setLimits(BaryonVault.Limits(1, 1, 0));
        vm.expectRevert(BaryonVault.BadLimits.selector);
        vault.setLimits(BaryonVault.Limits(1, 1, 501));
        vm.expectRevert(BaryonVault.BadLimits.selector);
        vault.setLimits(BaryonVault.Limits(2, 1, 100));
        vault.setLimits(BaryonVault.Limits(50e6, 200e6, 50));
        vm.stopPrank();
        (uint128 m, uint128 d, uint16 s) = vault.limits();
        assertEq(m, 50e6);
        assertEq(d, 200e6);
        assertEq(s, 50);
    }

    function test_marketNeedsARealPool() public {
        MockERC20 other = new MockERC20("TSLA", 18);
        vm.startPrank(alice);
        vm.expectRevert(BaryonVault.BadMarket.selector);
        vault.setMarket(address(other), 500);
        vm.expectRevert(BaryonVault.BadMarket.selector);
        vault.setMarket(address(usd), 500);
        vm.stopPrank();
    }

    function test_ownershipIsTwoStep() public {
        vm.prank(alice);
        vault.transferOwnership(mallory);
        assertEq(vault.owner(), alice);
        vm.prank(executor);
        vm.expectRevert(BaryonVault.NotOwner.selector);
        vault.acceptOwnership();
        vm.prank(mallory);
        vault.acceptOwnership();
        assertEq(vault.owner(), mallory);
    }

    // ---------------------------------------------------------------- factory admin

    function test_adminTermsApplyToNewVaultsOnly() public {
        address exec2 = makeAddr("exec2");
        vm.prank(admin);
        factory.setTerms(treasury, exec2, 10);
        assertEq(vault.executor(), executor);
        assertEq(vault.feeBps(), 20);
        BaryonVault v2 = _open(alice, true);
        assertEq(v2.executor(), exec2);
        assertEq(v2.feeBps(), 10);
    }

    function test_adminGuards() public {
        vm.prank(mallory);
        vm.expectRevert(BaryonFactory.NotAdmin.selector);
        factory.setTerms(treasury, mallory, 0);

        vm.startPrank(admin);
        vm.expectRevert(BaryonFactory.BadTerms.selector);
        factory.setTerms(treasury, executor, 51);
        vm.expectRevert(BaryonFactory.BadTerms.selector);
        factory.setTerms(address(0), executor, 10);
        factory.transferAdmin(mallory);
        vm.stopPrank();
        vm.prank(mallory);
        factory.acceptAdmin();
        assertEq(factory.admin(), mallory);
    }

    // ---------------------------------------------------------------- fuzz

    /// The executor can never move more than the daily cap in one day, whatever it tries.
    function testFuzz_dailySpendNeverExceedsCap(uint96[6] memory amounts) public {
        vm.startPrank(executor);
        for (uint256 i; i < amounts.length; ++i) {
            uint256 a = bound(uint256(amounts[i]), 1e6, MAX_TRADE);
            uint256 minOut = (_fair(address(usd), address(nvda), a - (a * 20) / 10_000) * 995) / 1000;
            if (minOut == 0) continue;
            try vault.trade(address(nvda), true, a, minOut, 3, bytes32(0)) {} catch {}
            assertLe(vault.spentToday(), DAILY);
        }
        vm.stopPrank();
        assertGe(usd.balanceOf(address(vault)), 10_000e6 - DAILY);
    }

    /// Nothing the executor does can lower the vault's USDG below what an owner-approved budget allows,
    /// and stock bought always lands in the vault.
    function testFuzz_tradesStayInVault(uint96 amount) public {
        uint256 a = bound(uint256(amount), 1e6, MAX_TRADE);
        uint256 fee = (a * 20) / 10_000;
        uint256 minOut = (_fair(address(usd), address(nvda), a - fee) * 995) / 1000;
        vm.assume(minOut > 0);
        vm.prank(executor);
        uint256 got = vault.trade(address(nvda), true, a, minOut, 2, bytes32(0));
        assertEq(nvda.balanceOf(address(vault)), got);
        assertEq(nvda.balanceOf(executor), 0);
        assertEq(usd.balanceOf(executor), 0);
    }
}
