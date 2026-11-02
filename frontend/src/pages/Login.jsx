
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, Lock, Eye, EyeOff, ArrowRight } from 'lucide-react'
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
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    })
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

      const validationErrors = err.response?.data?.errors
      const firstError = validationErrors
        ? Object.values(validationErrors)[0]?.[0]
        : null

      setError(firstError || message || 'Une erreur est survenue. Réessayez.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">

        <Link to="/" className="auth-back">
          <ArrowRight size={16} />
          Retour à l'accueil
        </Link>

        <div className="auth-heading">
          <span className="auth-eyebrow">LAALEJ AGRICOLE</span>
          <h1>Bienvenue !</h1>
          <p>Connectez-vous à votre compte pour continuer.</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">

          <div className="auth-field">
            <label htmlFor="email">Adresse e-mail</label>

            <div className="auth-input-wrapper">
              <Mail size={19} />
              <input
                id="email"
                type="email"
                name="email"
                placeholder="exemple@email.com"
                value={form.email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="password">Mot de passe</label>

            <div className="auth-input-wrapper">
              <Lock size={19} />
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
                aria-label="Afficher ou masquer le mot de passe"
              >
                {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
              </button>
            </div>
          </div>

          {error && (
            <p className="auth-error">{error}</p>
          )}

          <button
            type="submit"
            className="auth-submit"
            disabled={loading}
          >
            {loading ? 'Connexion...' : 'Se connecter'}
          </button>

        </form>

        <p className="auth-register">
          Vous n'avez pas encore de compte ?
          {' '}
          <Link to="/register">Créer un compte</Link>
        </p>

      </div>
    </main>
  )
}

export default Login
