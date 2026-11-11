
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff } from 'lucide-react'
import { loginUser } from '../services/api'

function Login() {
  const navigate = useNavigate()

  const [form, setForm] = useState({
    email: '',
    password: '',
  })

  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      await loginUser(form)
      navigate('/', { replace: true })
    } catch (err) {
      const message = err.response?.data?.message
      const errors = err.response?.data?.errors
      const firstError = errors
        ? Object.values(errors)[0]?.[0]
        : null

      setError(firstError || message || 'Une erreur est survenue.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-content">
        <h1>Connexion</h1>

        <p className="auth-description">
          Accédez à vos commandes et à vos informations.
        </p>

        <form onSubmit={handleSubmit} className="auth-form">

          <div className="auth-field">
            <label htmlFor="email">Email</label>

            <div className="auth-input-wrapper">
              <Mail size={17} />

              <input
                id="email"
                type="email"
                name="email"
                placeholder="Votre adresse email"
                value={form.email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="password">Mot de passe</label>

            <div className="auth-input-wrapper">
              <Lock size={17} />

              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="Votre mot de passe"
                value={form.password}
                onChange={handleChange}
                required
              />

              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword
                  ? <EyeOff size={17} />
                  : <Eye size={17} />}
              </button>
            </div>
          </div>

          {error && <p className="auth-error">{error}</p>}

          <button
            type="submit"
            className="auth-submit"
            disabled={loading}
          >
            {loading ? 'Connexion...' : 'Se connecter'}
          </button>
        </form>

        <p className="auth-register">
          Nouveau chez Laalej ?{' '}
          <Link to="/register">Créer un compte</Link>
        </p>
      </div>
    </main>
  )
}

export default Login
