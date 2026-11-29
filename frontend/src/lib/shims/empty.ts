// Empty module for the browser bundle. The @anchor-lang/core browser build's NodeWallet (reads the ANCHOR_WALLET file)
// references require("fs"), which breaks the build. That code never runs in the browser.
const empty = {};
export default empty;
