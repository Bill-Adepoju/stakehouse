#!/bin/sh
# Runs the visual specs inside the pinned cypress/included container (see the `visual`
# service in docker-compose.yml), so snapshots render the same on every machine.
#   UPDATE_SNAPSHOTS=true  writes new baselines instead of comparing
set -e

# The container runs as root. Hand everything it writes back to the owner of the project
# folder when it exits (pass or fail), or later steps on Linux can't clean the reports up.
owner="$(stat -c '%u:%g' /work)"
trap 'chown -R "$owner" reports cypress/snapshots 2>/dev/null || true' EXIT

# The project's node_modules may be built for another OS; install Linux ones in the container.
npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
if [ "$UPDATE_SNAPSHOTS" = "true" ]; then
  expose="updateSnapshots=true"
else
  expose="requireSnapshots=true"
fi
cypress run \
  --config 'specPattern=cypress/visual/**/*.cy.ts,retries=0' \
  --reporter-options 'reportDir=reports/raw/visual,overwrite=false,html=false,json=true,code=false' \
  --expose "$expose"
