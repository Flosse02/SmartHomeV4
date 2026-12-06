// lib/solar.ts — the Sigenergy entity ids the Solar tab reads, shared by the
// browser hook (useSolar) and the server-side HA bridge (phone app).
export const SOLAR_ENTITIES = {
  pvPower:            'sensor.sigen_inverter_pv_power',
  batterySoc:         'sensor.sigen_plant_battery_state_of_charge',
  batteryCharging:    'binary_sensor.sigen_plant_battery_charging',
  batteryDischarging: 'binary_sensor.sigen_plant_battery_discharging',
  gridImport:         'sensor.sigen_plant_grid_import_power',
  gridExport:         'sensor.sigen_plant_grid_export_power',
  consumedPower:      'sensor.sigen_plant_consumed_power',
} as const;
