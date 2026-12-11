export const wheelNames = ["Front left", "Front right", "Rear left", "Rear right"]

export function WheelOverlay() {
  return (
    <svg id="wheel-overlay" aria-hidden="true">
      <g id="wheel-load-bars" visibility="hidden">
        {wheelNames.map(name => (
          <g key={name}>
            <path className="load-leader" />
            <rect className="load-bar" width="5" />
            <text className="load-label" />
          </g>
        ))}
      </g>
      <g id="wheel-slip-arc" visibility="hidden">
        <path className="wheel-heading" />
        <path className="hub-travel" />
        <path className="slip-arc" />
        <text className="slip-label" />
      </g>
    </svg>
  )
}

export function GripPlot() {
  return (
    <div id="grip-plot" hidden role="group" aria-label="Friction ellipse for the selected wheel">
      <svg viewBox="-78 -69 156 138" role="img" aria-label="Lateral force on the horizontal axis and longitudinal force on the vertical axis">
        <path className="grip-axes" d="M-60 0H60 M0 -57V57 M-52 -2v4 M52 -2v4 M-2 -52h4 M-2 52h4" />
        <text x="51" y="-5">+Fᵧ</text><text x="4" y="-54">+Fₓ</text>
        <ellipse id="grip-limit" cx="0" cy="0" />
        <circle id="grip-point" r="3.4" />
        <text id="grip-scale" x="-72" y="63" />
      </svg>
      <div className="grip-data">
        <strong id="grip-wheel"></strong>
        <table aria-label="Tire forces in kilonewtons">
          <thead><tr><th>Axis</th><th>Force</th><th>Limit</th></tr></thead>
          <tbody>
            <tr><th scope="row">Fₓ</th><td id="grip-fx"></td><td id="grip-limit-x"></td></tr>
            <tr><th scope="row">Fᵧ</th><td id="grip-fy"></td><td id="grip-limit-y"></td></tr>
          </tbody>
        </table>
        <output id="grip-use"></output>
      </div>
    </div>
  )
}
