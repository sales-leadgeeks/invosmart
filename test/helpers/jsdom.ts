// What jsdom lacks and the components use.

// jsdom has no modal dialogs (https://github.com/jsdom/jsdom/issues/3294).
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}

if (typeof Element !== "undefined") Element.prototype.scrollIntoView ??= () => undefined;

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

global.ResizeObserver = MockResizeObserver;

export {};
