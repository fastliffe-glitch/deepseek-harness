#!/usr/bin/env bash
# Does the real FASTLIFE CODE image start and accept a sign-in inside the CPU and
# memory limits of small Northflank compute plans? Runs the real engine under
# `docker run --cpus --memory` and reports start time and memory per plan.
# Informational: it never fails the job, it publishes exact measurements.
# Usage: resource-fit.sh <plan-name> <cpus> <memory> <host-port>
set -u
PLAN=$1; CPUS=$2; MEM=$3; HP=$4
NAME="fit-$PLAN"
H="p01--fastlife-code--fit0000000000.code.run"
PW="fit-$(openssl rand -hex 12)"
docker run -d --name "$NAME" --cpus "$CPUS" --memory "$MEM" --memory-swap "$MEM" -p "$HP:10000" \
  -e FASTLIFE_ACCESS_PASSWORD="$PW" -e NF_HOSTS="$H" fastlife-code >/dev/null
start=$(date +%s); result="never healthy within 600 s"
for i in $(seq 1 300); do
  if [ "$(docker inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null)" != true ]; then
    result="container stopped (OOMKilled=$(docker inspect -f '{{.State.OOMKilled}}' "$NAME"), exit=$(docker inspect -f '{{.State.ExitCode}}' "$NAME"))"; break
  fi
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$HP/__fastlife/health")" = 200 ]; then
    result="healthy after $(( $(date +%s) - start )) s"; break
  fi
  sleep 2
done
login="not tried"
if [[ "$result" == healthy* ]]; then
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "Host: $H" -H 'X-Forwarded-Proto: https' -d "password=$PW" "http://127.0.0.1:$HP/__fastlife/login")
  login="sign-in HTTP $code"
  sleep 20
fi
mem=$(docker stats --no-stream --format '{{.MemUsage}}' "$NAME" 2>/dev/null || echo unknown)
echo "::notice title=Resource fit $PLAN ($CPUS vCPU / $MEM)::$result; $login; memory $mem"
docker logs "$NAME" 2>&1 | sed -E 's/token=[^& ]+/token=<redacted>/g' | tail -15
docker rm -f "$NAME" >/dev/null 2>&1
exit 0
