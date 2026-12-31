// 브라우저 콘솔에서 시험: localhost에서 열고 이 파일 내용을 실행. AI는 가짜 응답을 쓴다.
window.__dl = [];
HTMLAnchorElement.prototype.click = function () { __dl.push({ name: this.download, url: this.href }); };
URL.revokeObjectURL = () => {};
const wait = ms => new Promise(r => setTimeout(r, ms));
const blob = await (await fetch('test/sample.pdf', { cache: 'reload' })).blob();
const dt = new DataTransfer();
dt.items.add(new File([blob], 'sample.pdf', { type: 'application/pdf' }));
document.getElementById('drop').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
await wait(3000);
document.getElementById('sent').open = true;
await wait(300);
