pragma circom 2.1.6;

include "./NullTokenPackage.circom";

component main {public [packageRoot, asset, chainId, vault]} = NullTokenPackageValidity();
