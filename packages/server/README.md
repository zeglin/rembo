# rembo-server

The hub for [rembo](https://www.npmjs.com/package/rembo), shared memory for
Claude Code. It is one Node.js process with a SQLite file. Your machines send
it encrypted notes and it passes them on. It can't read them.

Pre-release. More at <https://rembo.dev>.

## Install on a server

For a Linux server with systemd (x64 or ARM) there is a script that does the
whole thing: its own Node.js under `/opt/rembo`, a locked-down systemd
service, a self-signed certificate that clients pin, and a daily backup.

```
curl -fsSLO https://raw.githubusercontent.com/zeglin/rembo/main/scripts/install-hub.sh
curl -fsSL https://registry.npmjs.org/rembo-server/-/rembo-server-0.1.0.tgz | tar xz
sudo sh install-hub.sh <public-address> <port> package/dist/cli.js
sudo rembo-server key create --url https://<public-address>:<port>
```

Read the script before you run it with sudo. It does not touch your firewall,
so open `<port>`/tcp yourself. The last command prints the account key that
`rembo setup` asks for on each machine. Running the script again upgrades the
hub and keeps the certificate, the database and the keys.

Once every machine is connected (`sudo rembo-server device list`, column
`cert`), run `sudo rembo-server mtls on` and restart the hub
(`sudo systemctl restart rembo-hub`). From then on it drops any connection
that doesn't present a known device certificate.

## Admin commands

```
sudo rembo-server status
sudo rembo-server key create | list | revoke
sudo rembo-server device list | revoke
sudo rembo-server mtls on | off
sudo rembo-server backup
```

There is no admin API on the network. You run these over SSH.

## Running it some other way

`rembo-server serve --host <address> --port <port> --tls` is what the service
runs. It needs Node.js 24.16 or newer (not 25, and 26 from 26.1). Run
`rembo-server --help` for the rest.

## License

MIT. Source and issues: <https://github.com/zeglin/rembo>.
