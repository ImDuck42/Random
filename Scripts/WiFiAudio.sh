#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

echo "Scanning network for streamable speakers..."
mapfile -t devices < <(
  timeout 4 avahi-browse -a -r -p -t -k 2>/dev/null | awk -F';' '
    function decode_escapes(text,  char_code) {
      while (match(text, /\\[0-9][0-9][0-9]/)) {
        char_code = substr(text, RSTART + 1, 3) + 0
        text = substr(text, 1, RSTART - 1) sprintf("%c", char_code) substr(text, RSTART + 4)
      }
      return text
    }
    /^=;/ && $3 == "IPv4" && ($5 == "_raop._tcp" || $5 == "_pulse-sink._tcp") {
      device_name = decode_escapes($4)
      sub(/^[0-9A-Fa-f]+@/, "", device_name)
      unique_key = $5 "|" $8 "|" $9
      if (!seen[unique_key]++)
        printf "%s\t%s\t%s\t%s\n", $5, device_name, $8, $9
    }
  '
)

if (( ${#devices[@]} == 0 )); then
  echo "No streamable audio devices found." >&2
  exit 1
fi

for index in "${!devices[@]}"; do
  IFS=$'\t' read -r service_type device_name device_ip device_port <<< "${devices[$index]}"
  protocol=$([[ "$service_type" == "_raop._tcp" ]] && echo "AirPlay" || echo "PulseAudio")
  printf "[%d] %s (%s - %s)\n" "$((index + 1))" "$device_name" "$device_ip" "$protocol"
done

read -rp "Select device [1-${#devices[@]}] (q to quit): " choice
[[ "${choice,,}" == "q" || -z "$choice" ]] && exit 0
if ! [[ "$choice" =~ ^[0-9]+$ ]] || (( choice < 1 || choice > ${#devices[@]} )); then
  echo "Invalid selection." >&2
  exit 1
fi

IFS=$'\t' read -r service_type device_name device_ip device_port <<< "${devices[$((choice - 1))]}"

find_sink_by_ip() {
  pactl list sinks | awk -v target_ip="$1" '
    BEGIN { if (target_ip == "") exit; gsub(/\./, "\\.", target_ip) }
    /^Sink #/  { sink_name = ""; sink_block = "" }
    { sink_block = sink_block "\n" $0 }
    /^\tName:/ { sub(/^\tName:[[:space:]]*/, ""); sink_name = $0 }
    sink_name != "" && sink_block ~ ("(^|[^0-9])" target_ip "([^0-9]|$)") { print sink_name; exit }
  '
}

selected_sink=$(find_sink_by_ip "$device_ip")

if [[ -z "$selected_sink" ]]; then
  if [[ "$service_type" == "_pulse-sink._tcp" ]]; then
    selected_sink="net_$(echo "${device_name}_${device_ip}" | tr -cs 'A-Za-z0-9._' '_')"
    pactl load-module module-tunnel-sink "server=tcp:${device_ip}:${device_port}" "sink_name=${selected_sink}" "sink_properties=device.description=\"${device_name//\"/}\"" >/dev/null
  else
    nohup pw-cli -m load-module libpipewire-module-raop-discover \
      "{ stream.rules = [ { matches = [ { raop.ip = \"${device_ip}\" } ] actions = { create-stream = {} } } ] }" \
      </dev/null >/dev/null 2>&1 &
    for _ in {1..10}; do
      selected_sink=$(find_sink_by_ip "$device_ip")
      [[ -n "$selected_sink" ]] && break
      sleep 1
    done
  fi
fi

if [[ -z "$selected_sink" ]]; then
  echo "Failed to add sink for $device_name ($device_ip)." >&2
  exit 1
fi

pactl set-default-sink "$selected_sink"
for stream_id in $(pactl list short sink-inputs | awk '{print $1}'); do
  pactl move-sink-input "$stream_id" "$selected_sink" 2>/dev/null || true
done

echo "Output set to: $device_name ($selected_sink)"