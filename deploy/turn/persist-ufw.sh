#!/usr/bin/env bash
# Run as the VPS operator. Only UFW needs sudo. Do not reload the shared firewall.
set -euo pipefail
project=kore-standards-turnstaging-dykjqv
container=$project-coturn-1
network=${project}_default
test "$(docker inspect "$container" --format '{{.State.Health.Status}}')" = healthy
test "$(docker inspect "$container" --format '{{.HostConfig.NetworkMode}}')" = "$network"
ip=$(docker inspect "$container" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')
bridge=br-$(docker network inspect "$network" --format '{{.Id}}' | cut -c1-12)
[[ $ip =~ ^[0-9]+(\.[0-9]+){3}$ && -d /sys/class/net/$bridge && -d /sys/class/net/eth0 ]]
ip route get "$ip" | grep -Fq "dev $bridge "
rules=(udp:3478 tcp:3478 tcp:5349 udp:32000:32063)
for rule in "${rules[@]}"; do
  sudo ufw route allow in on eth0 out on "$bridge" proto "${rule%%:*}" \
    from any to "$ip" port "${rule#*:}" comment 'kore-turn-staging'
done
sudo ufw status | grep -F kore-turn-staging
