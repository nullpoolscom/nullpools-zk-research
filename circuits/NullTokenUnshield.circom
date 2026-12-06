pragma circom 2.1.6;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";
include "./NullTokenPackage.circom";

template HashPair() {
    signal input left;
    signal input right;
    signal output out;
    component hash = Poseidon(2);
    hash.inputs[0] <== left;
    hash.inputs[1] <== right;
    out <== hash.out;
}

template NullTokenUnshield() {
    var NULLIFIER_DOMAIN = 893409328973430093284093402934832309480234093234;
    var META_DOMAIN = 5490348534093485934859304859348593401234848;
    var AUTH_DOMAIN = 319820394829349284092840293840923840203948;
    signal input globalRoot;
    signal input packageRoot;
    signal input asset;
    signal input grossAmount;
    signal input creator;
    signal input poolIdHigh;
    signal input poolIdLow;
    signal input recipient;
    signal input chainId;
    signal input vault;
    signal input packageNullifier;
    signal input spendAuthorization;

    signal input packageNonce;
    signal input genuine[21];
    signal input ownerSecret[21];
    signal input nullifierSecret[21];
    signal input treeIndexBits[32];
    signal input pathElements[32];

    component packageTree = NullTokenPackageTree();
    component amountBits = Num2Bits(128);
    component poolIdHighBits = Num2Bits(128);
    component poolIdLowBits = Num2Bits(128);
    component pathHashes[32];
    signal pathNodes[33];
    signal selectedLeft[32];
    signal selectedLeftSibling[32];
    signal selectedRightSibling[32];
    signal selectedRight[32];
    signal selectedOwnerSecret[22];
    signal selectedNullifierSecret[22];
    component nullifierHash[5];
    component metadataHash[8];
    component authorizationHash[9];

    amountBits.in <== grossAmount;
    poolIdHighBits.in <== poolIdHigh;
    poolIdLowBits.in <== poolIdLow;

    packageTree.asset <== asset;
    packageTree.chainId <== chainId;
    packageTree.vault <== vault;
    packageTree.packageNonce <== packageNonce;

    selectedOwnerSecret[0] <== 0;
    selectedNullifierSecret[0] <== 0;
    for (var i = 0; i < 21; i++) {
        packageTree.genuine[i] <== genuine[i];
        packageTree.ownerSecret[i] <== ownerSecret[i];
        packageTree.nullifierSecret[i] <== nullifierSecret[i];
        selectedOwnerSecret[i + 1] <== selectedOwnerSecret[i] + genuine[i] * ownerSecret[i];
        selectedNullifierSecret[i + 1] <== selectedNullifierSecret[i] + genuine[i] * nullifierSecret[i];
    }
    packageTree.root === packageRoot;

    nullifierHash[0] = Poseidon(2);
    nullifierHash[0].inputs[0] <== NULLIFIER_DOMAIN;
    nullifierHash[0].inputs[1] <== packageTree.root;
    nullifierHash[1] = Poseidon(2);
    nullifierHash[1].inputs[0] <== nullifierHash[0].out;
    nullifierHash[1].inputs[1] <== selectedNullifierSecret[21];
    nullifierHash[2] = Poseidon(2);
    nullifierHash[2].inputs[0] <== nullifierHash[1].out;
    nullifierHash[2].inputs[1] <== asset;
    nullifierHash[3] = Poseidon(2);
    nullifierHash[3].inputs[0] <== nullifierHash[2].out;
    nullifierHash[3].inputs[1] <== chainId;
    nullifierHash[4] = Poseidon(2);
    nullifierHash[4].inputs[0] <== nullifierHash[3].out;
    nullifierHash[4].inputs[1] <== vault;
    nullifierHash[4].out === packageNullifier;

    metadataHash[0] = Poseidon(2);
    metadataHash[0].inputs[0] <== META_DOMAIN;
    metadataHash[0].inputs[1] <== packageRoot;
    metadataHash[1] = Poseidon(2);
    metadataHash[1].inputs[0] <== metadataHash[0].out;
    metadataHash[1].inputs[1] <== asset;
    metadataHash[2] = Poseidon(2);
    metadataHash[2].inputs[0] <== metadataHash[1].out;
    metadataHash[2].inputs[1] <== grossAmount;
    metadataHash[3] = Poseidon(2);
    metadataHash[3].inputs[0] <== metadataHash[2].out;
    metadataHash[3].inputs[1] <== creator;
    metadataHash[4] = Poseidon(2);
    metadataHash[4].inputs[0] <== metadataHash[3].out;
    metadataHash[4].inputs[1] <== poolIdHigh;
    metadataHash[5] = Poseidon(2);
    metadataHash[5].inputs[0] <== metadataHash[4].out;
    metadataHash[5].inputs[1] <== poolIdLow;
    metadataHash[6] = Poseidon(2);
    metadataHash[6].inputs[0] <== metadataHash[5].out;
    metadataHash[6].inputs[1] <== chainId;
    metadataHash[7] = Poseidon(2);
    metadataHash[7].inputs[0] <== metadataHash[6].out;
    metadataHash[7].inputs[1] <== vault;

    pathNodes[0] <== metadataHash[7].out;
    for (var level = 0; level < 32; level++) {
        treeIndexBits[level] * (treeIndexBits[level] - 1) === 0;
        selectedLeft[level] <== pathNodes[level] * (1 - treeIndexBits[level]);
        selectedLeftSibling[level] <== pathElements[level] * treeIndexBits[level];
        selectedRightSibling[level] <== pathElements[level] * (1 - treeIndexBits[level]);
        selectedRight[level] <== pathNodes[level] * treeIndexBits[level];
        pathHashes[level] = Poseidon(2);
        pathHashes[level].inputs[0] <== selectedLeft[level] + selectedLeftSibling[level];
        pathHashes[level].inputs[1] <== selectedRightSibling[level] + selectedRight[level];
        pathNodes[level + 1] <== pathHashes[level].out;
    }
    pathNodes[32] === globalRoot;

    authorizationHash[0] = Poseidon(2);
    authorizationHash[0].inputs[0] <== AUTH_DOMAIN;
    authorizationHash[0].inputs[1] <== selectedOwnerSecret[21];
    authorizationHash[1] = Poseidon(2);
    authorizationHash[1].inputs[0] <== authorizationHash[0].out;
    authorizationHash[1].inputs[1] <== packageNullifier;
    authorizationHash[2] = Poseidon(2);
    authorizationHash[2].inputs[0] <== authorizationHash[1].out;
    authorizationHash[2].inputs[1] <== asset;
    authorizationHash[3] = Poseidon(2);
    authorizationHash[3].inputs[0] <== authorizationHash[2].out;
    authorizationHash[3].inputs[1] <== grossAmount;
    authorizationHash[4] = Poseidon(2);
    authorizationHash[4].inputs[0] <== authorizationHash[3].out;
    authorizationHash[4].inputs[1] <== creator;
    authorizationHash[5] = Poseidon(2);
    authorizationHash[5].inputs[0] <== authorizationHash[4].out;
    authorizationHash[5].inputs[1] <== poolIdHigh;
    authorizationHash[6] = Poseidon(2);
    authorizationHash[6].inputs[0] <== authorizationHash[5].out;
    authorizationHash[6].inputs[1] <== poolIdLow;
    authorizationHash[7] = Poseidon(2);
    authorizationHash[7].inputs[0] <== authorizationHash[6].out;
    authorizationHash[7].inputs[1] <== recipient;
    authorizationHash[8] = Poseidon(2);
    authorizationHash[8].inputs[0] <== authorizationHash[7].out;
    authorizationHash[8].inputs[1] <== chainId;
    authorizationHash[8].out === spendAuthorization;
}

component main {public [
    globalRoot,
    packageRoot,
    asset,
    grossAmount,
    creator,
    poolIdHigh,
    poolIdLow,
    recipient,
    chainId,
    vault,
    packageNullifier,
    spendAuthorization
]} = NullTokenUnshield();
