// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {BaryonFactory} from "../src/BaryonFactory.sol";

/// Deploys the Baryon factory (and its vault implementation) on Robinhood Chain.
///
/// Run it through `npm run deploy:contracts` in the project root, which checks the settings and the
/// chain first and reads the result back. The deployer's key comes from DEPLOYER_PRIVATE_KEY.
contract Deploy is Script {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant ROUTER = 0xCaf681a66D020601342297493863E78C959E5cb2; // Uniswap SwapRouter02
    address constant V3_FACTORY = 0x1f7d7550B1b028f7571E69A784071F0205FD2EfA;

    function run() external returns (BaryonFactory factory) {
        address admin = vm.envAddress("ADMIN");
        address treasury = vm.envAddress("TREASURY");
        address executor = vm.envAddress("EXECUTOR");
        uint16 feeBps = uint16(vm.envOr("FEE_BPS", uint256(20)));

        vm.startBroadcast(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        factory = new BaryonFactory(USDG, ROUTER, V3_FACTORY, admin, treasury, executor, feeBps);
        vm.stopBroadcast();

        console2.log("BaryonFactory:", address(factory));
        console2.log("Vault implementation:", factory.implementation());
    }
}
