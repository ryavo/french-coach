# French Coach location server (Docker)

Three containers:
- **db**: PostgreSQL 16, never exposed to the internet.
- **api**: PostgREST, which turns two SQL functions into HTTPS endpoints.
- **caddy**: free automatic HTTPS (Let's Encrypt). Only `/rpc/put_loc` and `/rpc/get_loc` are reachable.

The database only stores encrypted blobs. The key to read them exists only inside each private link, so nobody with server access (you included) can see anyone's location. Links unused for 7 days are deleted automatically.

## Deploy on a Hostinger VPS (Ubuntu with Docker)

1. **Pick an address.**
   - With a domain: add a DNS **A record**, e.g. `loc.yourdomain.com` → your VPS IP (Hostinger hPanel → Domains → DNS).
   - Without a domain: use `loc.<ip-with-dashes>.sslip.io`, e.g. `loc.203-0-113-7.sslip.io`. It works right away.
2. **Open ports 80 and 443** if the VPS firewall is on: `sudo ufw allow 80,443/tcp` (plus any firewall in hPanel → VPS → Security).
3. **Copy this folder to the VPS and start it:**
   ```sh
   git clone https://github.com/ryavo/french-coach.git
   cd french-coach/server
   cp .env.example .env
   sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/; s/^AUTHENTICATOR_PASSWORD=.*/AUTHENTICATOR_PASSWORD=$(openssl rand -hex 24)/" .env
   nano .env            # set LOC_DOMAIN
   docker compose up -d
   ```
4. **Check it** (after about 30 seconds):
   ```sh
   curl -s -X POST https://LOC_DOMAIN/rpc/get_loc -H 'Content-Type: application/json' -d '{"p_id":"testtesttesttest"}'
   ```
   The answer `null` means everything works.
5. In the app, set `LOC_SERVER = 'https://LOC_DOMAIN'` at the top of `locate.js`, then commit and push.

## If ports 80/443 are already used
Hostinger's Docker template, or another site on the VPS, may already run a web server such as Traefik or Nginx. Then either:
- set `HTTP_PORT=8080` and `HTTPS_PORT=8443` in `.env` and use `LOC_SERVER = 'https://LOC_DOMAIN:8443'`. This needs port 80 to still reach Caddy for the certificate, so it only works if 80 is free; or
- remove the `caddy` service, and have the existing proxy send `https://LOC_DOMAIN` to the `api` container's port 3000. Allow only `/rpc/put_loc` and `/rpc/get_loc`.

## Maintenance
- Update: `docker compose pull && docker compose up -d`
- Logs: `docker compose logs -f api`
- Wipe all stored locations: `docker compose exec db psql -U postgres -d frenchcoach -c "truncate private.locations"`
