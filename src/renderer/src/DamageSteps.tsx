import type { DamageStep } from '../../core/damage'

/** The damage after every step of the damage order. */
export function DamageSteps({ steps }: { steps: readonly DamageStep[] }) {
  return (
    <table className="damage-steps">
      <caption>How it is calculated</caption>
      <thead>
        <tr>
          <th scope="col">Step</th>
          <th scope="col">Change</th>
          <th scope="col">Damage</th>
        </tr>
      </thead>
      <tbody>
        {steps.map(({ name, change, damage }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{change}</td>
            <td>{damage}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
