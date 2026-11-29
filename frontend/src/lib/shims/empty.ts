// 브라우저 번들용 빈 모듈. @anchor-lang/core 브라우저 빌드의 NodeWallet(ANCHOR_WALLET 파일 읽기)이
// require("fs")를 참조해 생기는 빌드 오류를 막는다. 브라우저에서는 그 코드가 실행되지 않는다.
const empty = {};
export default empty;
