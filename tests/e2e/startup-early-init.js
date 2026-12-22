// Test-only: keep parallel compilation pending long enough to exercise input races.
const status = WebGL2RenderingContext.prototype.getProgramParameter;
let until = 0;
WebGL2RenderingContext.prototype.getProgramParameter = function(program, parameter) {
  if (parameter === 0x91b1 && document.querySelector('#dl-name')?.textContent.includes('Snowflake')) {
    until ||= performance.now() + 400;
    if (performance.now() < until) return false;
  }
  return status.call(this, program, parameter);
};
window.__earlyInput = false;
const observer = new MutationObserver(() => {
  if (window.__earlyInput || !document.querySelector('#dl-name')?.textContent.includes('Snowflake') || !document.querySelector('#glb')?.disabled) return;
  window.__earlyInput = true;
  document.querySelector('[name=make][value=star]').click();
  document.querySelector('[name=finish][value=matte]').click();
  const transfer = new DataTransfer();
  transfer.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="10" y="20" width="80" height="60" fill="#123456"/></svg>'], 'early-choice.svg', { type: 'image/svg+xml' }));
  const file = document.querySelector('#file'); file.files = transfer.files; file.dispatchEvent(new Event('change'));
  observer.disconnect();
});
observer.observe(document, { subtree: true, childList: true, attributes: true });
