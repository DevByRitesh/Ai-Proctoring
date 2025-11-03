// Suppress ResizeObserver errors
const originalError = console.error;
console.error = (...args) => {
  if (args[0]?.includes?.('ResizeObserver loop completed')) {
    return;
  }
  originalError.apply(console, args);
};

window.addEventListener('error', (e) => {
  if (e.message.includes('ResizeObserver loop completed')) {
    e.stopImmediatePropagation();
  }
});