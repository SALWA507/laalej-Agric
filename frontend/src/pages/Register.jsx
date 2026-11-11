
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  User,
  Mail,
  Phone,
  Lock,
  Eye,
  EyeOff,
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
      setError('Les mots de passe ne correspondent pas.')
      return
    }

    setLoading(true)

    try {
      await registerUser(form)
      navigate('/login', { replace: true })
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
      <div className="auth-content register-content">

        <h1>Créer un compte</h1>

        <p className="auth-description">
          Suivez vos commandes et commandez plus vite.
        </p>

        <form onSubmit={handleSubmit} className="auth-form">

          <div className="register-name-row">
            <div className="auth-field">
              <label htmlFor="first_name">Prénom</label>
              <div className="auth-input-wrapper">
                <User size={17} />
                <input
                  id="first_name"
                  name="first_name"
                  type="text"
                  placeholder="Votre prénom"
                  value={form.first_name}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="last_name">Nom</label>
              <div className="auth-input-wrapper">
                <input
                  id="last_name"
                  name="last_name"
                  type="text"
                  placeholder="Votre nom"
                  value={form.last_name}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="register-email">Email</label>
            <div className="auth-input-wrapper">
              <Mail size={17} />
              <input
                id="register-email"
                name="email"
                type="email"
                placeholder="Votre adresse email"
                value={form.email}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="phone">Téléphone</label>
            <div className="auth-input-wrapper">
              <Phone size={17} />
              <input
                id="phone"
                name="phone"
                type="tel"
                placeholder="Votre numéro de téléphone"
                value={form.phone}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="register-password">
              Mot de passe (6 caractères min.)
            </label>
            <div className="auth-input-wrapper">
              <Lock size={17} />
              <input
                id="register-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="Votre mot de passe"
                minLength={6}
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
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="password_confirmation">
              Confirmer le mot de passe
            </label>
            <div className="auth-input-wrapper">
              <Lock size={17} />
              <input
                id="password_confirmation"
                name="password_confirmation"
                type={showConfirmation ? 'text' : 'password'}
                placeholder="Confirmez votre mot de passe"
                value={form.password_confirmation}
                onChange={handleChange}
                required
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowConfirmation(!showConfirmation)}
                aria-label="Afficher ou masquer la confirmation"
              >
                {showConfirmation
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
            {loading ? 'Création...' : 'Créer mon compte'}
          </button>

        </form>

        <p className="auth-register">
          Déjà client ?{' '}
          <Link to="/login">Se connecter</Link>
        </p>

      </div>
    </main>
  )
}

export default Register
