import { useState } from 'react';
import { Lock, User } from 'lucide-react';
import { verifyCredentials } from '../api/client.ts';

interface LoginPageProps {
  onSuccess: (auth: { token: string; username: string }) => void;
}

export function LoginPage({ onSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const auth = await verifyCredentials(username.trim(), password);
      onSuccess(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wrong ID or password.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = () => {
    setUsername('admin');
    setPassword('1234');
    setError(null);
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <h1>FIFO Inventory</h1>
        <p className="login-subtitle">Sign in to view live stock and costs.</p>

        <form onSubmit={handleSubmit} className="login-form">
          <label className="field">
            <span>User ID</span>
            <div className="input-wrap">
              <User size={16} />
              <input
                type="text"
                placeholder="admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoFocus
              />
            </div>
          </label>

          <label className="field">
            <span>Password</span>
            <div className="input-wrap">
              <Lock size={16} />
              <input
                type="password"
                placeholder="••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </label>

          {error && <div className="alert alert-error">{error}</div>}

          <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
            {loading ? 'Checking...' : 'Login'}
          </button>
        </form>

        <div className="demo-hint">
          <div>
            Demo: <code>admin</code> / <code>1234</code>
          </div>
          <button type="button" className="btn-link" onClick={fillDemo}>
            Auto-fill
          </button>
        </div>
      </div>
    </div>
  );
}
