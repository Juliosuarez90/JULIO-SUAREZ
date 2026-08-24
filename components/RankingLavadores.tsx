interface RankingLavadoresProps {
  ranking: { id: string; nombre: string; total: number }[];
  columnaTotal?: string;
}

export function RankingLavadores({ ranking, columnaTotal = "Fallas" }: RankingLavadoresProps) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr>
          <th>Lavador</th>
          <th>{columnaTotal}</th>
        </tr>
      </thead>
      <tbody>
        {ranking.map((r) => (
          <tr key={r.id}>
            <td>{r.nombre}</td>
            <td>{r.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
