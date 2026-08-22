interface RankingLavadoresProps {
  ranking: { usuarioId: string; email: string; totalFallas: number }[];
}

export function RankingLavadores({ ranking }: RankingLavadoresProps) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr>
          <th>Lavador</th>
          <th>Fallas</th>
        </tr>
      </thead>
      <tbody>
        {ranking.map((r) => (
          <tr key={r.usuarioId}>
            <td>{r.email}</td>
            <td>{r.totalFallas}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
