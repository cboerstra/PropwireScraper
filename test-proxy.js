const axios = require('axios');

// Your proxy list from Webshare
const proxies = [
    { host: '31.59.20.176', port: 6754 },
    { host: '198.23.239.134', port: 6540 },
    { host: '45.38.107.97', port: 6014 },
    { host: '107.172.163.27', port: 6543 },
    { host: '198.105.121.200', port: 6462 },
    { host: '216.10.27.159', port: 6837 },
    { host: '142.111.67.146', port: 5611 },
    { host: '191.96.254.138', port: 6185 },
    { host: '31.58.9.4', port: 6077 },
    { host: '23.26.71.145', port: 5628 }
];

const auth = {
    username: 'nrxdmslr',
    password: 'fmzdiixjtc6e'
};

async function checkProxies() {
    for (const p of proxies) {
        try {
            const response = await axios.get('http://ipv4.webshare.io/', {
                proxy: {
                    protocol: 'http',
                    host: p.host,
                    port: p.port,
                    auth: auth
                },
                timeout: 5000 // 5 second timeout
            });
            console.log(`✅ Success | Proxy: ${p.host} | Detected IP: ${response.data.trim()}`);
        } catch (error) {
            console.error(`❌ Failed  | Proxy: ${p.host} | Error: ${error.message}`);
        }
    }
}

checkProxies();