import { MAP_NAMES, type MapConfig } from '../../../shared/src/map-config.js';

export function RoomMapSelect({ value, onChange, className }: {
  value: MapConfig['id'];
  onChange: (id: MapConfig['id']) => void;
  className: string;
}) {
  return (
    <label className={className}>
      <span>地图</span>
      <select aria-label="地图" value={value} onChange={event => onChange(event.target.value as MapConfig['id'])}>
        {Object.entries(MAP_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  );
}
