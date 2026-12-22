/**
 * Cancellable counterpart of Three 0.170's compileAsync. That implementation
 * polls material properties after disposal/context loss, outside its promise.
 * Capture programs instead, and stop before touching them when aborted.
 * Program.isReady is the same internal method used by the pinned 0.170 API.
 */
export async function warmRenderer(renderer, scene, camera, signal, wait = waitForDriver) {
  if (signal.aborted) return false;
  renderer.compile(scene, camera);
  const programs = [...renderer.info.programs];
  // Also give drivers without KHR_parallel_shader_compile a chance to finish.
  await wait(signal);
  while (!signal.aborted) {
    if (programs.every(program => program.isReady())) return true;
    await wait(signal);
  }
  return false;
}

function waitForDriver(signal) {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, 10);
    signal.addEventListener('abort', done, { once: true });
    if (signal.aborted) done();
  });
}
