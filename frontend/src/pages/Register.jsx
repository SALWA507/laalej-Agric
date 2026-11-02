
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  UserRound,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
} from 'lucide-react'
import { registerUser } from '../services/api'

function Register() {
  const navigate = useNavigate()

  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    password: '',
    password_confirmation: '',
  })

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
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

    if (form.password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.')
      return
    }

    if (form.password !== form.password_confirmation) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }

    try {
      setLoading(true)

      await registerUser(form)

      navigate('/', { replace: true })
    } catch (err) {
      const validationErrors = err.response?.data?.errors

      const firstError = validationErrors
        ? Object.values(validationErrors)[0]?.[0]
        : null

      setError(
        firstError ||
          err.response?.data?.message ||
          'Une erreur est survenue. Réessayez.'
      )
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

          <h1>Créer un compte</h1>

          <p>
            Suivez vos commandes et commandez plus vite.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">

          {/* Prénom */}
          <div className="auth-field">
            <label htmlFor="first_name">
              Prénom
            </label>

            <div className="auth-input-wrapper">
              <UserRound size={19} />

              <input
                id="first_name"
                type="text"
                name="first_name"
                placeholder="Votre prénom"
                value={form.first_name}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {/* Nom */}
          <div className="auth-field">
            <label htmlFor="last_name">
              Nom
            </label>

            <div className="auth-input-wrapper">
              <UserRound size={19} />

              <input
                id="last_name"
                type="text"
                name="last_name"
                placeholder="Votre nom"
                value={form.last_name}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {/* Email */}
          <div className="auth-field">
            <label htmlFor="register-email">
              Email
            </label>

            <div className="auth-input-wrapper">
              <Mail size={19} />

              <input
                id="register-email"
                type="email"
                name="email"
                placeholder="exemple@email.com"
                value={form.email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {/* Téléphone */}
          <div className="auth-field">
            <label htmlFor="phone">
              Téléphone
            </label>

            <div className="auth-input-wrapper">
              <Phone size={19} />

              <input
                id="phone"
                type="tel"
                name="phone"
                placeholder="06 XX XX XX XX"
                value={form.phone}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {/* Mot de passe */}
          <div className="auth-field">
            <label htmlFor="register-password">
              Mot de passe (6 caractères min.)
            </label>

            <div className="auth-input-wrapper">
              <Lock size={19} />

              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="Minimum 6 caractères"
                value={form.password}
                onChange={handleChange}
                minLength={6}
                required
              />

              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
              >
                {showPassword ? (
                  <EyeOff size={19} />
                ) : (
                  <Eye size={19} />
                )}
              </button>
            </div>
          </div>

          {/* Confirmation */}
          <div className="auth-field">
            <label htmlFor="password-confirmation">
              Confirmer le mot de passe
            </label>

            <div className="auth-input-wrapper">
              <Lock size={19} />

              <input
                id="password-confirmation"
                type={showConfirmation ? 'text' : 'password'}
                name="password_confirmation"
                placeholder="Confirmez votre mot de passe"
                value={form.password_confirmation}
                onChange={handleChange}
                required
              />

              <button
                type="button"
                className="auth-password-toggle"
                onClick={() =>
                  setShowConfirmation(!showConfirmation)
                }
                aria-label={
                  showConfirmation
                    ? 'Masquer la confirmation'
                    : 'Afficher la confirmation'
                }
              >
                {showConfirmation ? (
                  <EyeOff size={19} />
                ) : (
                  <Eye size={19} />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p className="auth-error">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="auth-submit"
            disabled={loading}
          >
            {loading
              ? 'Création du compte...'
              : 'Créer mon compte'}
          </button>

        </form>

        <p className="auth-register">
          Déjà client ?{' '}
          <Link to="/login">
            Se connecter
          </Link>
        </p>

      </div>
    </main>
  )
}

export default Register