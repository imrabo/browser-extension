chrome.runtime.onMessage.addListener((message, _, sendResponse) => {
  if (message?.type === 'PING_IMRABO_CONTENT') {
    sendResponse({ ok: true, url: window.location.href, title: document.title })
    return true
  }

  return false
})
