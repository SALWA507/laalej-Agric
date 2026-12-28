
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
    const { name, value } = e.target

    setForm((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    setError('')
    setLoading(true)

    try {
      const data = await loginUser(form)

      // Vérifier les données retournées par Laravel
      const user = data.user

      if (!user || !data.token) {
        throw new Error('Les données de connexion sont invalides.')
      }

      // Récupérer le rôle de l'utilisateur
      const role = String(user.role || '').toLowerCase().trim()

      console.log('Utilisateur connecté :', user)
      console.log('Rôle utilisateur :', role)

      // Redirection selon le rôle
      if (role === 'admin') {
        navigate('/admin', { replace: true })
      } else {
        navigate('/', { replace: true })
      }

    } catch (err) {
      console.error(
        'Erreur de connexion :',
        err.response?.data || err.message || err
      )

      const message = err.response?.data?.message
      const errors = err.response?.data?.errors

      const firstError = errors
        ? Object.values(errors)[0]?.[0]
        : null

      setError(
        firstError ||
        message ||
        err.message ||
        'Une erreur est survenue. Veuillez réessayer.'
      )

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

          {/* Email */}
          <div className="auth-field">
            <label htmlFor="email">
              Email
            </label>

            <div className="auth-input-wrapper">
              <Mail size={17} />

              <input
                id="email"
                type="email"
                name="email"
                placeholder="Votre adresse email"
                value={form.email}
                onChange={handleChange}
                autoComplete="email"
                required
              />
            </div>
          </div>

          {/* Mot de passe */}
          <div className="auth-field">
            <label htmlFor="password">
              Mot de passe
            </label>

            <div className="auth-input-wrapper">
              <Lock size={17} />

              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="Votre mot de passe"
                value={form.password}
                onChange={handleChange}
                autoComplete="current-password"
                required
              />

              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
              >
                {showPassword
                  ? <EyeOff size={17} />
                  : <Eye size={17} />
                }
              </button>
            </div>
          </div>

          {/* Message d'erreur */}
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}

          {/* Bouton connexion */}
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
          <Link to="/register">
            Créer un compte
          </Link>
        </p>

      </div>
    </main>
  )
}

export default Login
