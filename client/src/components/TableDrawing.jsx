import { CHAIR, chairOwners, geometry, initials } from '../hall.js';

/** Стільниця і стільці. renderChair дає змогу зробити стілець із гостем рухомим. */
export function TableDrawing({ table, scale, colors, renderChair }) {
  const g = geometry(table);
  const px = (m) => `${m * scale}px`;
  return (
    <>
      <span className={`top-${table.shape} table-top`}
        style={{ width: px(g.w), height: px(g.h), left: px(g.halfX - g.w / 2), top: px(g.halfY - g.h / 2), transform: `rotate(${table.rotation}deg)` }} />
      <span className="table-label" style={{ left: px(g.halfX), top: px(g.halfY) }}>
        <b>{table.number}</b>{table.forKids && <em>дитячий</em>}<small>{table.capacity - table.free}/{table.capacity}</small>
      </span>
      {chairOwners(table).map((owner, i) => {
        const [x, y] = g.chairs[i];
        const style = { left: px(g.halfX + x - CHAIR / 2), top: px(g.halfY + y - CHAIR / 2), width: px(CHAIR), height: px(CHAIR), fontSize: px(CHAIR * 0.4) };
        const className = owner ? `chair taken ${colors.get(owner.guest.group) ?? 'none'}${owner.companion ? ' companion' : ''}` : 'chair';
        // Дитина за дитячим столом: «Д»; супутник: «+1»
        const text = owner ? (owner.guest.kids ? 'Д' : owner.companion ? '+1' : initials(owner.guest.fullName)) : '';
        return renderChair && owner
          ? renderChair({ key: i, owner, className, style, text })
          : <span key={i} className={className} style={style}>{text}</span>;
      })}
    </>
  );
}

/** Пояснення кольорів груп. */
export const GroupLegend = ({ colors }) => colors.size > 0 && (
  <ul className="legend" aria-label="Кольори груп">
    {[...colors].map(([name, color]) => <li key={name}><i className={`chair taken ${color}`} />{name}</li>)}
  </ul>
);

/** Нерухомий план залу для звіту. */
export function HallPicture({ hall, tables, colors, width }) {
  const scale = width / hall.width;
  return (
    <div className="hall still" role="img" aria-label={`План залу: столів ${tables.length}`} style={{ width, height: hall.length * scale }}>
      {tables.map((t) => {
        const g = geometry(t);
        return (
          <div key={t.id} className="hall-table" style={{ left: (t.posX - g.halfX) * scale, top: (t.posY - g.halfY) * scale, width: 2 * g.halfX * scale, height: 2 * g.halfY * scale }}>
            <TableDrawing table={t} scale={scale} colors={colors} />
          </div>
        );
      })}
    </div>
  );
}
