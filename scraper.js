const axios = require('axios');
const proxies = require('./proxyConfig');

let proxyIndex = 0;

/**
 * Picks the next proxy in the list
 */
function getNextProxy() {
    const proxy = proxies.list[proxyIndex];
    proxyIndex = (proxyIndex + 1) % proxies.list.length;
    return {
        protocol: 'http',
        host: proxy.host,
        port: proxy.port,
        auth: proxies.auth
    };
}

/**
 * Performs a GET request with automatic proxy rotation on failure
 */
async function scrapeWithRetry(url, retries = 3) {
    for (let i = 0; i < retries; i++) {
        const currentProxy = getNextProxy();
        
        try {
            console.log(`📡 [Attempt ${i + 1}] Requesting via ${currentProxy.host}...`);
            const response = await axios.get(url, {
                proxy: currentProxy,
                timeout: 8000, // 8 second timeout
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36'
                }
            });
            
            console.log(`✅ Success from ${currentProxy.host}`);
            return response.data;

        } catch (error) {
            console.error(`⚠️ Proxy ${currentProxy.host} failed: ${error.message}`);
            if (i === retries - 1) throw new Error("Maximum retries reached. All proxies failed.");
        }
    }
}

// --- TEST THE SCRIPT ---
const testUrl = 'http://ipv4.webshare.io/';
scrapeWithRetry(testUrl)
    .then(html => console.log("Verified IP:", html.trim()))
    .catch(err => console.error("Final Error:", err.message));