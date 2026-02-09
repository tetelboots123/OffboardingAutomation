import { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';

const socket = io();

function App() {
  const [ticketId, setTicketId] = useState('');
  const [ticketInfo, setTicketInfo] = useState(null);
  const [ticketError, setTicketError] = useState('');
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketVerified, setTicketVerified] = useState(false);

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [userInfo, setUserInfo] = useState(null);
  const [userError, setUserError] = useState('');
  const [userLoading, setUserLoading] = useState(false);

  const [forwardTo, setForwardTo] = useState('');
  const [forwarding, setForwarding] = useState(false);
  const [forwardResult, setForwardResult] = useState(null);

  const [delegateTo, setDelegateTo] = useState('');
  const [delegating, setDelegating] = useState(false);
  const [delegateResult, setDelegateResult] = useState(null);

  const [offboarding, setOffboarding] = useState(false);
  const [offboardResult, setOffboardResult] = useState(null);

  const [logs, setLogs] = useState([]);
  const logEndRef = useRef(null);

  useEffect(() => {
    socket.on('log', (entry) => {
      setLogs((prev) => [...prev, entry]);
    });
    return () => socket.off('log');
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const resetAll = () => {
    setTicketVerified(false);
    setTicketInfo(null);
    setTicketError('');
    setUserInfo(null);
    setUserError('');
    setOffboardResult(null);
    setForwardResult(null);
    setDelegateResult(null);
    setEmail('');
    setDisplayName('');
    setForwardTo('');
    setDelegateTo('');
  };

  const verifyTicket = async () => {
    if (!ticketId) return;
    setTicketLoading(true);
    resetAll();
    try {
      const res = await fetch(`/api/ticket/${ticketId}`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Ticket not found');
      }
      const data = await res.json();
      setTicketInfo(data);
      setTicketVerified(true);
      if (data.parsed?.email) setEmail(data.parsed.email);
      if (data.parsed?.displayName) setDisplayName(data.parsed.displayName);
      if (data.parsed?.forwardTo) setForwardTo(data.parsed.forwardTo);
    } catch (err) {
      setTicketError(err.message);
      setTicketVerified(false);
    } finally {
      setTicketLoading(false);
    }
  };

  const lookupUser = async () => {
    if (!email) return;
    setUserLoading(true);
    setUserError('');
    setUserInfo(null);
    try {
      const res = await fetch(`/api/user/${encodeURIComponent(email)}`);
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'User not found');
      }
      setUserInfo(await res.json());
    } catch (err) {
      setUserError(err.message);
    } finally {
      setUserLoading(false);
    }
  };

  const setupForwarding = async () => {
    if (!email || !forwardTo) return;
    setForwarding(true);
    setForwardResult(null);
    try {
      const res = await fetch('/api/forward-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, forwardTo }),
      });
      const data = await res.json();
      setForwardResult(data);
    } catch (err) {
      setForwardResult({ success: false, error: err.message });
    } finally {
      setForwarding(false);
    }
  };

  const setupDelegation = async () => {
    if (!email || !delegateTo) return;
    setDelegating(true);
    setDelegateResult(null);
    try {
      const res = await fetch('/api/mailbox-delegate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, delegateTo }),
      });
      const data = await res.json();
      setDelegateResult(data);
    } catch (err) {
      setDelegateResult({ success: false, error: err.message });
    } finally {
      setDelegating(false);
    }
  };

  const offboardUser = async () => {
    if (!email || !ticketVerified) return;
    setOffboarding(true);
    setOffboardResult(null);
    try {
      const res = await fetch('/api/offboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, displayName, ticketId }),
      });
      const data = await res.json();
      setOffboardResult(data);
    } catch (err) {
      setOffboardResult({ success: false, error: err.message });
    } finally {
      setOffboarding(false);
    }
  };

  const levelColor = (level) => {
    if (level === 'error') return '#ff6b6b';
    if (level === 'warn') return '#ffd43b';
    return '#51cf66';
  };

  return (
    <div className="app">
      <header>
        <h1>Offboarding Automation</h1>
        <p className="subtitle">HaloPSA + Microsoft Entra ID</p>
      </header>

      <div className="panels">
        <div className="left-panel">
          {/* Step 1: Ticket Verification */}
          <section className="card">
            <h2>1. Verify HaloPSA Ticket</h2>
            <div className="input-row">
              <input
                type="text"
                placeholder="Enter Ticket ID"
                value={ticketId}
                onChange={(e) => {
                  setTicketId(e.target.value);
                  resetAll();
                }}
                onKeyDown={(e) => e.key === 'Enter' && verifyTicket()}
              />
              <button onClick={verifyTicket} disabled={ticketLoading || !ticketId}>
                {ticketLoading ? 'Verifying...' : 'Verify Ticket'}
              </button>
            </div>
            {ticketError && <div className="error-msg">{ticketError}</div>}
            {ticketInfo && (
              <div className="result-box verified">
                <div className="verified-badge">Ticket Verified</div>
                <div className="result-row"><span className="label">Summary:</span> {ticketInfo.ticket.summary}</div>
                <div className="result-row"><span className="label">Status:</span> {ticketInfo.ticket.status}</div>
                <hr />
                <div className="result-row"><span className="label">Name:</span> {ticketInfo.parsed.displayName || 'N/A'}</div>
                <div className="result-row"><span className="label">Email:</span> {ticketInfo.parsed.email || 'N/A'}</div>
                <div className="result-row"><span className="label">Exit Date:</span> {ticketInfo.parsed.offboardDate || 'N/A'}</div>
                <div className="result-row"><span className="label">Exit Time:</span> {ticketInfo.parsed.exitTime || 'N/A'}</div>
                {ticketInfo.parsed.forwardTo && (
                  <div className="result-row"><span className="label">Forward To:</span> {ticketInfo.parsed.forwardTo}</div>
                )}
                {ticketInfo.parsed.mailboxAccess && (
                  <div className="result-row"><span className="label">Mailbox Access:</span> Requested</div>
                )}
              </div>
            )}
          </section>

          {/* Step 2: User Details */}
          <section className={`card ${!ticketVerified ? 'card-locked' : ''}`}>
            <h2>2. User Details</h2>
            {!ticketVerified && (
              <div className="lock-overlay">
                <div className="lock-msg">Verify a HaloPSA ticket first</div>
              </div>
            )}
            <div className="form-row">
              <div className="form-group">
                <label>Email Address</label>
                <input
                  type="email"
                  placeholder="user@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={!ticketVerified}
                />
              </div>
              <div className="form-group">
                <label>Display Name</label>
                <input
                  type="text"
                  placeholder="First Last"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={!ticketVerified}
                />
              </div>
            </div>
            <button onClick={lookupUser} disabled={!ticketVerified || userLoading || !email}>
              {userLoading ? 'Looking up...' : 'Lookup User in Entra ID'}
            </button>

            {userError && <div className="error-msg">{userError}</div>}
            {userInfo && (
              <div className="result-box">
                <div className="result-row"><span className="label">Display Name:</span> {userInfo.displayName}</div>
                <div className="result-row"><span className="label">Email:</span> {userInfo.mail}</div>
                <div className="result-row"><span className="label">UPN:</span> {userInfo.userPrincipalName}</div>
                <div className="result-row"><span className="label">Job Title:</span> {userInfo.jobTitle || 'N/A'}</div>
                <div className="result-row"><span className="label">Department:</span> {userInfo.department || 'N/A'}</div>
                <hr />
                <div className="result-row">
                  <span className="label">Licenses ({userInfo.licenses.length}):</span>
                </div>
                {userInfo.licenses.length === 0 && (
                  <div className="result-row license-item">No licenses assigned</div>
                )}
                {userInfo.licenses.map((lic, i) => (
                  <div key={i} className="result-row license-item">
                    <span className="license-name">{lic.skuPartNumber}</span>
                    <span className="license-id">{lic.skuId}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Step 3: Pre-Offboard Actions */}
          <section className={`card ${!ticketVerified ? 'card-locked' : ''}`}>
            <h2>3. Pre-Offboard Actions</h2>
            {!ticketVerified && (
              <div className="lock-overlay">
                <div className="lock-msg">Verify a HaloPSA ticket first</div>
              </div>
            )}

            {/* Email Forwarding */}
            <div className="action-block">
              <label>Email Forwarding</label>
              <p className="hint">Forward all incoming emails to another address</p>
              <div className="input-row">
                <input
                  type="email"
                  placeholder="forward-to@company.com"
                  value={forwardTo}
                  onChange={(e) => setForwardTo(e.target.value)}
                  disabled={!ticketVerified}
                />
                <button onClick={setupForwarding} disabled={!ticketVerified || forwarding || !email || !forwardTo}>
                  {forwarding ? 'Setting up...' : 'Setup Forwarding'}
                </button>
              </div>
              {forwardResult && (
                <div className={`action-result ${forwardResult.success ? 'success' : 'failure'}`}>
                  {forwardResult.success ? 'Email forwarding configured' : `Failed: ${forwardResult.error}`}
                </div>
              )}
            </div>

            {/* Mailbox Delegation */}
            <div className="action-block">
              <label>Mailbox Delegation (Manage & Read)</label>
              <p className="hint">Grant another user access to this mailbox</p>
              <div className="input-row">
                <input
                  type="email"
                  placeholder="delegate@company.com"
                  value={delegateTo}
                  onChange={(e) => setDelegateTo(e.target.value)}
                  disabled={!ticketVerified}
                />
                <button onClick={setupDelegation} disabled={!ticketVerified || delegating || !email || !delegateTo}>
                  {delegating ? 'Granting...' : 'Grant Access'}
                </button>
              </div>
              {delegateResult && (
                <div className={`action-result ${delegateResult.success ? 'success' : 'failure'}`}>
                  {delegateResult.success ? 'Mailbox access granted' : `Failed: ${delegateResult.error}`}
                </div>
              )}
            </div>
          </section>

          {/* Step 4: Execute Offboarding */}
          <section className={`card ${!ticketVerified ? 'card-locked' : ''}`}>
            <h2>4. Execute Offboarding</h2>
            {!ticketVerified && (
              <div className="lock-overlay">
                <div className="lock-msg">Verify a HaloPSA ticket first</div>
              </div>
            )}
            <p className="hint">This will rename the user (z- prefix), remove all licenses, and soft-delete the account (30-day recovery window).</p>
            <button
              className="btn-danger btn-full"
              onClick={offboardUser}
              disabled={!ticketVerified || offboarding || !email}
            >
              {offboarding ? 'Offboarding in progress...' : 'Offboard User'}
            </button>

            {offboardResult && (
              <div className={`result-box ${offboardResult.success ? 'success' : 'failure'}`}>
                {offboardResult.success
                  ? 'User offboarded successfully!'
                  : `Failed: ${offboardResult.error}`}
              </div>
            )}
          </section>
        </div>

        {/* Live Logs */}
        <div className="right-panel">
          <section className="card log-card">
            <div className="log-header">
              <h2>Live Logs</h2>
              <button className="btn-small" onClick={() => setLogs([])}>Clear</button>
            </div>
            <div className="log-panel">
              {logs.length === 0 && <div className="log-empty">Waiting for activity...</div>}
              {logs.map((entry, i) => (
                <div key={i} className="log-entry" style={{ color: levelColor(entry.level) }}>
                  <span className="log-time">{entry.timestamp}</span>
                  <span className="log-level">[{entry.level}]</span>
                  <span className="log-msg">{entry.message}</span>
                  {entry.meta && Object.keys(entry.meta).length > 0 && (
                    <span className="log-meta"> {JSON.stringify(entry.meta)}</span>
                  )}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default App;
