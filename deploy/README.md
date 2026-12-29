# Digital Future • BSC testnet server

These commands assume a fresh Ubuntu 24.04 VPS, sudo access, systemd, Nginx and a domain hosted at the site root. They use the supplied prebuilt ZIP. Run each block in the same Bash session. If the host already runs a web server, adapt its site configuration and avoid overwriting an existing site.

## 1. Prepare the host

Point the domain's DNS A record at the server's public IPv4 address. Add an AAAA record only for working IPv6. Allow incoming HTTP and HTTPS on ports 80 and 443 and keep your SSH access. The API binds only to 127.0.0.1 port 8787. The server needs outbound HTTPS to the npm registry and BSC testnet RPC. No database, signer or blockchain node is required.

Upload digital-future-server.zip to your SSH user's home directory. Set DOMAIN to the hostname only, without a scheme, path or trailing slash.

```bash
DOMAIN=digitalfuture.asia
sudo apt update
sudo apt install -y unzip curl nginx certbot python3-certbot-nginx
```

Use a system-wide Node.js 22 installation with npm for the API. If the server does not have Node, one option on a fresh Ubuntu host is the following NodeSource installation. Review the downloaded repository setup script before running it with sudo.

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x -o "$HOME/nodesource-22.sh"
less "$HOME/nodesource-22.sh"
sudo bash "$HOME/nodesource-22.sh"
sudo apt install -y nodejs
```

```bash
/usr/bin/node --version
npm --version
unzip "$HOME/digital-future-server.zip" -d "$HOME/digital-future-release"
cd "$HOME/digital-future-release"
npm ci --omit=dev --ignore-scripts
```

The package contains a standalone API dependency lock and the compiled frontend. Do not run npm run build in this ZIP. To build from source separately, set the three VITE variables before building and use the updated history.mjs and src/membership.js from the same release.

## 2. Configure the service

The commands below substitute the domain in both templates. Review server.env.example first. It contains only public testnet settings. If you use a private RPC, edit MEMBERSHIP_RPC_URL in /etc/digital-future.env with sudoedit after installation. Keep it out of VITE variables.

```bash
sudo install -d -m 755 /opt/digital-future /var/www/digital-future
sudo cp -R backend src node_modules package.json package-lock.json /opt/digital-future/
sudo chmod -R a+rX /opt/digital-future
sudo cp -R dist/. /var/www/digital-future/
sudo chmod -R a+rX /var/www/digital-future
sed "s/digitalfuture.asia/$DOMAIN/g" server.env.example > server.env
sudo install -m 600 server.env /etc/digital-future.env
sudo install -m 644 digital-future.service /etc/systemd/system/digital-future.service
sudo systemctl daemon-reload
sudo systemctl enable --now digital-future.service
sudo systemctl status digital-future.service --no-pager
```

Only dist contents belong in the public document root. Keep .env, code, scripts and private keys out of that directory. The service uses systemd EnvironmentFile. No dotenv command or PM2 is needed.

## 3. Publish and enable HTTPS

```bash
sed "s/digitalfuture.asia/$DOMAIN/g" digital-future.nginx > digital-future.conf
sudo install -m 644 digital-future.conf /etc/nginx/sites-available/digital-future
sudo ln -s /etc/nginx/sites-available/digital-future /etc/nginx/sites-enabled/digital-future
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx --redirect -d "$DOMAIN"
sudo certbot renew --dry-run
```

The symlink is created once. On later updates keep the Certbot-managed site configuration. If the domain uses another TLS reverse proxy, configure HTTPS there instead. For same-domain history, preserve the /history path and query string.

## 4. Verify the site and history

```bash
ROOT=0x6c27e207B39dAe9B19D5Df1e172a062e1c76a9Aa
curl -fsS "http://127.0.0.1:8787/history?wallet=$ROOT&before=151335961"
curl -fsS "https://$DOMAIN/history?wallet=$ROOT&before=151335961"
curl -fsSI "https://$DOMAIN/"
echo "https://$DOMAIN/?view=app"
echo "https://$DOMAIN/?ref=$ROOT#ticket"
```

Both history requests should return Registered at block 151335960 for member 1. A recent history page can legitimately be empty. Open the dashboard on BSC Testnet (chain 97) and connect the genesis wallet to check the member ID and Copy link. Opening the referral link in another wallet should prefill the sponsor. No account needs to register again for verification.

## Maintenance

- For API errors, use `sudo journalctl -u digital-future.service -n 60 --no-pager` and check the local curl first. The RPC must support eth_getLogs. Public providers can throttle traffic. Restart after changing the environment with `sudo systemctl restart digital-future.service`.
- If the dashboard says Demo network, confirm Nginx serves the new index.html and hashed assets. Clear any CDN cache and refresh the page. Editing server environment variables alone cannot change an already compiled website.
- For frontend updates, upload the new assets first and index.html last. Keep a backup of the previous release. Never run a contract deployment from the hosting server.
- For static hosting without Node, use the standalone frontend-only ZIP instead. Its history URL is empty and it does not need /history.
