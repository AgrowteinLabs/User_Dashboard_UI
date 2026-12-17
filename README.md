Agrowtrack User Dashboard
will update soon.


## Shared development deployment

Push to `develop` to build and deploy the user dashboard on the AgrowTrack
development EC2. The hosted dashboard proxies API requests to the dev backend
on the same instance.

Stop any local Vite process using port 5173, then run
`./scripts/start-dev-dashboard.ps1` in PowerShell with the AWS CLI and Session
Manager plugin available. Leave the tunnel open and visit
`http://127.0.0.1:5173`. Pass `-Profile <name>` if you use a profile other than
`bavos`.

Use `npm run dev` for the laptop backend or `npm run dev:ec2` to edit the
dashboard locally against the shared EC2 API through its separate tunnel.
