// Define our site categorizations
let distractingSites = ['instagram.com', 'tiktok.com', 'reddit.com', 'twitter.com', 'x.com', 'netflix.com', 'youtube.com/shorts'];
let productiveSites = ['classroom.google.com', 'wikipedia.org', 'github.com', 'stackoverflow.com', 'docs.google.com'];

// Load from storage immediately
chrome.storage.local.get(['distractingSites', 'productiveSites'], (res) => {
  if (res.distractingSites) distractingSites = res.distractingSites;
  if (res.productiveSites) productiveSites = res.productiveSites;
});

// Update lists if modified in the settings UI
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.distractingSites) distractingSites = changes.distractingSites.newValue;
    if (changes.productiveSites) productiveSites = changes.productiveSites.newValue;
  }
});

let currentWebsiteStatus = 'neutral';

// Helper to determine status from a URL
function determineSiteStatus(url) {
  if (!url || !url.startsWith('http')) return 'neutral';

  for (let site of distractingSites) {
    if (url.includes(site)) return 'distracting';
  }
  for (let site of productiveSites) {
    if (url.includes(site)) return 'productive';
  }
  return 'neutral';
}

// Helper to broadcast status to the Focus Guard app pages
function broadcastStatus(status, url) {
  currentWebsiteStatus = status;
  // Send message to any open extension pages (our index.html)
  chrome.runtime.sendMessage({
    type: 'WEBSITE_STATUS_CHANGED',
    status: status,
    url: url
  }).catch(() => {
    // Catch error if no receiving end is open
  });
}

// When the user clicks the extension icon in the toolbar, open our monitoring page
chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});

// Listen for tab switching
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    const status = determineSiteStatus(tab.url);
    broadcastStatus(status, tab.url);
  } catch (err) {
    console.error(err);
  }
});

// Listen for URL changes in the active tab (e.g. typing a new URL or navigating)
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    try {
      // Only care if the updated tab is currently the active one
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab && activeTab.id === tabId) {
        const status = determineSiteStatus(changeInfo.url);
        broadcastStatus(status, changeInfo.url);
      }
    } catch (err) {
      console.error(err);
    }
  }
});

// Also provide a way for the app page to request initial status when it loads
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'REQUEST_INITIAL_STATUS') {
    // Query active tab right now to get accurate status
    chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
      if (tab) {
        const status = determineSiteStatus(tab.url);
        currentWebsiteStatus = status;
        sendResponse({ status: status, url: tab.url });
      } else {
        sendResponse({ status: 'neutral', url: '' });
      }
    }).catch(() => {
      sendResponse({ status: currentWebsiteStatus, url: '' });
    });
    return true; // Indicates async response
  }
});
