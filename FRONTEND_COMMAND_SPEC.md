# SVG Farms Thiruvalla controller (svg001): command spec for the app and backend

This is what the controller firmware accepts. Messages that do not follow it are
dropped with a log on the device and nothing changes. The two problems seen in
the field logs are in the first section.

## 1. Changes needed on the frontend / backend

### 1.1 DeleteSchedule must use the same `schedule_id` that AddSchedule used

Seen in the device log:

```
AddSchedule    {"command":"AddSchedule","schedule_id":"p1_slot_2", ...}        -> saved as "p1_slot_2"
DeleteSchedule {"command":"DeleteSchedule","schedule_id":"6b14e782ecd56db6c0c691c9","pin":"P1"}
               -> "No schedule '6b14e782ecd56db6c0c691c9' to delete"
```

The controller stores each schedule under the `schedule_id` string it received
in AddSchedule and deletes only by an exact match on that string. It never sees
the backend database id, and it cannot delete by `pin` because one pin can hold
several schedules.

Pick one id and use it everywhere for that schedule:

- either create the schedule with the backend id:
  `{"command":"AddSchedule","schedule_id":"6b14e782ecd56db6c0c691c9", ...}`
  and delete with the same id,
- or keep `p1_slot_2` style ids and send that same string on delete.

`schedule_id` is limited to 31 characters. A 24-character Mongo ObjectId fits.

### 1.2 AddSchedule must always include `endTime`

Seen in the device log:

```
{"command":"AddSchedule","schedule_id":"p1_slot_2","enabled":true,"startTime":"06:00","day":[0,1,2,3,4,5,6],"controls":{...}}
-> "Invalid schedule: need schedule_id, startTime, endTime, day[] and controls{}"
```

The message was accepted only once `"endTime":"07:30"` was added. The
controller runs the `controls` command at `startTime` and the matching "off"
command at `endTime`, so `endTime` is mandatory. If the UI has no end time, send
one anyway (for example start plus one minute).

## 2. Transport

| Direction          | MQTT topic              | BLE characteristic                     |
|--------------------|-------------------------|----------------------------------------|
| commands to device | `esp32/svg001/sub`      | `ae586880-5b51-11ea-8e2d-0242ac130003` write |
| schedules to device| `esp32/svg001/schedule` (also accepted on `sub`) | same as commands |
| echo of each command | `esp32/svg001/feed`   | `ae586b64-5b51-11ea-8e2d-0242ac130003` notify |
| sensor telemetry   | `esp32/svg001/pub`      | `beb5483e-36e1-4688-b7f5-ea07361b26a8` notify |
| relay state        | `esp32/svg001/msg`      | not sent over BLE                      |

The same JSON works on MQTT and BLE. Every message the device parses is echoed
back unchanged on the feed topic / feedback characteristic. Unknown or invalid
messages are also echoed, so the echo is not a success acknowledgement. On a
BLE command the device additionally republishes it to `esp32/svg001/feed` when
the cloud link is up.

Payload limits: one MQTT message, plain JSON object, no array wrapper. The
`controls` object inside a schedule must serialise to under 255 characters.

## 3. Relay commands

Relays: `"P1"` temperature, `"P2"` humidity, `"P3"` CO2. `pin` is required on
every relay command. Command and value strings are case-insensitive.
`"command"` is the key; `"type"` is accepted as an alias.

```json
{"command": "SetMode",      "pin": "P1", "mode": "Auto", "threshold": 30, "offset": 1}
{"command": "SetMode",      "pin": "P1", "mode": "Manual", "state": "ON"}
{"command": "SetPower",     "pin": "P2", "state": "ON"}
{"command": "SetThreshold", "pin": "P3", "threshold": 1200, "offset": 100}
{"command": "SetTimer",     "pin": "P2", "timer_enabled": true, "on_mins": 10, "off_mins": 5}
{"command": "SetTimer",     "pin": "P2", "timer_enabled": false}
```

| Command        | Required fields                         | Optional                       | Notes |
|----------------|-----------------------------------------|--------------------------------|-------|
| `SetMode`      | `pin`, `mode` = `Auto` or `Manual`      | `threshold`, `offset` (Auto); `state` (Manual) | Manual without `state` keeps the last manual state. |
| `SetPower`     | `pin`, `state`                          |                                | If the relay is in Auto it switches to Manual and applies the state. |
| `SetThreshold` | `pin`, `threshold`                      | `offset`                       | Numbers, not strings. |
| `SetTimer`     | `pin`, `timer_enabled` (boolean)        | `on_mins`, `off_mins` (integers, minutes) | `enabled` is accepted as an alias of `timer_enabled`. Omitted minutes keep the stored values (defaults 10 on, 5 off). |

`state` accepts `"ON"`, `"OFF"`, `"1"`, `"0"`, `"true"`, `"false"` as strings,
or JSON booleans.

## 4. Schedules

Up to 10 schedules are stored on the device and survive a power cycle.

### Add or update

```json
{
  "command": "AddSchedule",
  "schedule_id": "6b14e782ecd56db6c0c691c9",
  "enabled": true,
  "startTime": "06:00",
  "endTime": "07:30",
  "day": [0, 1, 2, 3, 4, 5, 6],
  "controls": {"command": "SetMode", "pin": "P1", "mode": "Manual", "state": "ON"}
}
```

| Field         | Required | Format |
|---------------|----------|--------|
| `command`     | yes      | `AddSchedule`, `UpdateSchedule`, `EditSchedule` or `schedule`. `type` is accepted as the key instead of `command`. |
| `schedule_id` | yes      | non-empty string, max 31 characters, unique per schedule. Sending an existing id overwrites that schedule. |
| `startTime`   | yes      | `"HH:MM"` 24-hour, device local time (IST). |
| `endTime`     | yes      | `"HH:MM"` 24-hour. |
| `day`         | yes      | array with at least one entry. Numbers 0 (Sunday) to 6 (Saturday), or strings `"Sun"`..`"Sat"`. |
| `controls`    | yes      | one relay command object from section 3, including its own `pin`. |
| `enabled`     | no       | `false` removes the schedule from the device (the app keeps the definition and resends it when re-enabled). Omitted or `true` schedules it. |

At `startTime` the device runs `controls` as written. At `endTime` it runs the
same command with `state` forced to `"OFF"` (and `mode` to `Manual` if present),
or with `timer_enabled` set to `false` when `controls` is a `SetTimer`. Each
start and end fires once per day.

### Delete

```json
{"command": "DeleteSchedule", "schedule_id": "6b14e782ecd56db6c0c691c9"}
```

`DeleteSchedule` or `RemoveSchedule`. Only `schedule_id` is used; extra fields
such as `pin` are ignored. The id must be the one the schedule was created with.

## 5. Messages from the device

Telemetry, every ~2 s:

```json
{"Temperature": 30.67, "Humidity": 69.19, "CO2": 507}
```

Sensor faults replace the number with a string: `"Temperature":"t-er"`,
`"Humidity":"h-er"`, `"CO2":"co2-er"`.

Relay state on `esp32/svg001/msg`, sent on every relay change and five times
after each MQTT connect:

```json
{"pin": "P1", "state": "ON", "value": 30.67, "timestamp": 1765012345678}
```

`value` is the sensor reading that relay controls. `timestamp` is Unix time in
milliseconds.

## 6. BLE provisioning (unchanged)

Device name `AGR-xxxxxx`. Write to characteristic `ff01` of service `ff00`:

```json
{"pin": "123456"}
{"ssid": "network", "password": "secret"}
```

Status arrives on `ff02`: `{"status":"OK","reason":"Authenticated"}`,
`{"status":"error","reason":"Invalid PIN"}`,
`{"status":"OK","reason":"Credentials received"}`,
`{"status":"ok","reason":"Wifi connected"}`,
`{"status":"error","reason":"Wifi connection failed or timeout"}`,
`{"status":"error","reason":"Not authenticated"}`.

The PIN is needed once per power cycle of the controller, not on every
connection. A top-level `pin` on a message that also has `command` is treated
as the relay name, never as the provisioning PIN.
