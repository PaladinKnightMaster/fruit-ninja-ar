const canvas = document.querySelector<HTMLCanvasElement>('#game');
const startCamera = document.querySelector<HTMLButtonElement>('#start-camera');
const toggleDebug = document.querySelector<HTMLButtonElement>('#toggle-debug');

if (!canvas || !startCamera || !toggleDebug) {
  throw new Error('Camera Slice shell is missing required DOM nodes.');
}

startCamera.addEventListener('click', () => {
  startCamera.disabled = true;
  startCamera.textContent = 'Camera starts in the vision spike';
});

toggleDebug.addEventListener('click', () => {
  document.body.toggleAttribute('data-debug');
});
