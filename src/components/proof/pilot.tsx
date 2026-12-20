'use client'

export const pilot = process.env.NEXT_PUBLIC_PILOT === '1'
export const validPin = (value: string) => /^[0-9]{6}$/.test(value)

export function ApprovalPin({ value, onChange, create = false }: {
  value: string
  onChange: (value: string) => void
  create?: boolean
}) {
  return <label className="field">
    {create ? 'Choose a six-digit approval PIN *' : 'Approval PIN *'}
    <input
      type="password" name="pin" required inputMode="numeric" pattern="[0-9]{6}"
      minLength={6} maxLength={6} title="Enter exactly six digits"
      autoComplete={create ? 'new-password' : 'off'}
      value={value} onChange={event => onChange(event.target.value.replace(/[^0-9]/g, ''))}
      aria-describedby="approval-pin-help"
    />
    <span id="approval-pin-help" className="muted">{create
      ? 'You’ll need this PIN to approve artwork through your private link. Keep it separate from the link and never share it with the studio.'
      : 'Enter the six digits you chose when you submitted this request.'}</span>
  </label>
}
