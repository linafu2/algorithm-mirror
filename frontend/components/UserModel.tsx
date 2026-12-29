type UserModelProps = {
  profile: Record<string, number>;
};

// Bars are scaled so |5| fills the track; larger values are capped.
const BAR_SCALE = 20;

export function UserModel({ profile }: UserModelProps) {
  const entries = Object.entries(profile).sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <h2 className="text-xl font-semibold mb-3">Visible User Model</h2>

      {entries.length === 0 ? (
        <p className="text-neutral-400">
          Interact with posts to let the algorithm form a profile.
        </p>
      ) : (
        <ul className="space-y-3">
          {entries.map(([tag, value]) => (
            <li key={tag}>
              <div className="flex justify-between text-sm">
                <span>{tag}</span>
                <span>
                  {value > 0 ? "+" : ""}
                  {value.toFixed(1)}
                </span>
              </div>
              <div className="h-2 bg-neutral-800 rounded" aria-hidden="true">
                <div
                  className={`h-2 rounded ${value >= 0 ? "bg-white" : "bg-red-400"}`}
                  style={{ width: `${Math.min(Math.abs(value) * BAR_SCALE, 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
