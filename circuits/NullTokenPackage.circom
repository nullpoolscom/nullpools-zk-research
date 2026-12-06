pragma circom 2.1.6;

include "circomlib/circuits/poseidon.circom";

template NonZero() {
    signal input in;
    signal inverse;
    inverse <-- 1 / in;
    in * inverse === 1;
}

template NullTokenLeaf() {
    var TOKEN_DOMAIN = 213743452034235429347870254682760481724437362374603122578111011;
    signal input asset;
    signal input chainId;
    signal input vault;
    signal input packageNonce;
    signal input slot;
    signal input genuine;
    signal input ownerSecret;
    signal input nullifierSecret;
    signal output commitment;

    component h = Poseidon(9);
    h.inputs[0] <== TOKEN_DOMAIN;
    h.inputs[1] <== packageNonce;
    h.inputs[2] <== slot;
    h.inputs[3] <== genuine;
    h.inputs[4] <== asset;
    h.inputs[5] <== chainId;
    h.inputs[6] <== vault;
    h.inputs[7] <== ownerSecret;
    h.inputs[8] <== nullifierSecret;
    commitment <== h.out;
}

template NullTokenPackageTree() {
    var TREE_PADDING = 0;
    signal input asset;
    signal input chainId;
    signal input vault;
    signal input packageNonce;
    signal input genuine[21];
    signal input ownerSecret[21];
    signal input nullifierSecret[21];
    signal output root;
    signal output leaves[21];

    component leaf[21];
    component ownerNonzero[21];
    component nullifierNonzero[21];
    signal markerSum[22];
    signal nodes[6][32];
    component treeHashes[31];

    markerSum[0] <== 0;
    for (var i = 0; i < 21; i++) {
        genuine[i] * (genuine[i] - 1) === 0;
        markerSum[i + 1] <== markerSum[i] + genuine[i];

        ownerNonzero[i] = NonZero();
        ownerNonzero[i].in <== ownerSecret[i];

        nullifierNonzero[i] = NonZero();
        nullifierNonzero[i].in <== nullifierSecret[i];

        leaf[i] = NullTokenLeaf();
        leaf[i].asset <== asset;
        leaf[i].chainId <== chainId;
        leaf[i].vault <== vault;
        leaf[i].packageNonce <== packageNonce;
        leaf[i].slot <== i;
        leaf[i].genuine <== genuine[i];
        leaf[i].ownerSecret <== ownerSecret[i];
        leaf[i].nullifierSecret <== nullifierSecret[i];
        leaves[i] <== leaf[i].commitment;
        nodes[0][i] <== leaf[i].commitment;
    }
    markerSum[21] === 1;

    for (var padding = 21; padding < 32; padding++) {
        nodes[0][padding] <== TREE_PADDING;
    }

    var componentOffset = 0;
    var width = 16;
    for (var level = 0; level < 5; level++) {
        for (var j = 0; j < width; j++) {
            treeHashes[componentOffset + j] = Poseidon(2);
            treeHashes[componentOffset + j].inputs[0] <== nodes[level][2 * j];
            treeHashes[componentOffset + j].inputs[1] <== nodes[level][2 * j + 1];
            nodes[level + 1][j] <== treeHashes[componentOffset + j].out;
        }
        componentOffset += width;
        width = width / 2;
    }

    root <== nodes[5][0];
}

template NullTokenPackageValidity() {
    signal input packageRoot;
    signal input asset;
    signal input chainId;
    signal input vault;
    signal input packageNonce;
    signal input genuine[21];
    signal input ownerSecret[21];
    signal input nullifierSecret[21];

    component packageTree = NullTokenPackageTree();
    packageTree.asset <== asset;
    packageTree.chainId <== chainId;
    packageTree.vault <== vault;
    packageTree.packageNonce <== packageNonce;
    for (var i = 0; i < 21; i++) {
        packageTree.genuine[i] <== genuine[i];
        packageTree.ownerSecret[i] <== ownerSecret[i];
        packageTree.nullifierSecret[i] <== nullifierSecret[i];
    }
    packageTree.root === packageRoot;
}
