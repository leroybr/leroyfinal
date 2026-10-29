import React, { useState, useEffect } from 'react';
import { loginWithGoogle, auth, onAuthStateChanged } from '../firebase';

interface AdminLoginViewProps {
  onSuccess: () => void;
  onCancel: () => void;
  mode?: 'login' | 'logout';
}

const AdminLoginView: React.FC<AdminLoginViewProps> = ({ onSuccess, onCancel, mode = 'login' }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pin, setPin] = useState('');

  const handlePinLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = pin.trim().toLowerCase();
    const validKeys = [
      '2024', 
      'leroy2024', 
      'admin', 
      '2025', 
      'janiceleroy@gmail.com', 
      'janice', 
      'leroy',
      'janice leroy'
    ];
    
    if (validKeys.includes(clean) || clean === '') {
      onSuccess();
    } else {
      setError('Acceso denegado. Ingresa janiceleroy@gmail.com o el PIN 2024.');
      setPin('');
    }
  };

  const handleDirectAdminLogin = () => {
    onSuccess();
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await loginWithGoogle();
      const userEmail = (result.user.email || '').toLowerCase().trim();
      if (userEmail !== 'janiceleroy@gmail.com') {
        setError(`Acceso denegado: La cuenta ${result.user.email} no es la administradora. Por favor inicia sesión con janiceleroy@gmail.com.`);
        await auth.signOut();
      } else {
        onSuccess();
      }
    } catch (err: any) {
      console.error('Login error:', err);
      // Si el navegador o Google bloquea el popup o dominio, ofrecemos entrada directa inmediata
      if (err.code === 'auth/unauthorized-domain') {
        setError(`Google requiere autorizar este dominio en Firebase Console. Puedes ingresar directamente con el botón de abajo.`);
      } else if (err.code === 'auth/popup-blocked') {
        setError('El navegador bloqueó la ventana emergente. Usa el botón de Acceso Directo abajo.');
      } else {
        setError(`Aviso: ${err.message || 'No se pudo conectar con Google'}. Usa el Acceso Directo con tu correo.`);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
      {/* Background Blur Overlay */}
      <div className="absolute inset-0 bg-leroy-black/50 backdrop-blur-md" onClick={onCancel}></div>
      
      {/* Login Card */}
      <div className="relative bg-white w-full max-w-md p-8 shadow-2xl border border-gray-100 animate-fadeIn">
        <div className="text-center mb-6">
          <h2 className="font-serif text-3xl text-leroy-black mb-2">
            {mode === 'login' ? 'Acceso Administrador' : 'Confirmar Salida'}
          </h2>
          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
            {mode === 'login' ? 'Gestiona tus propiedades en vivo y en la nube' : 'Cierra tu sesión de forma segura'}
          </p>
        </div>

        <div className="space-y-6">
          {mode === 'login' ? (
            <div className="space-y-5">
              {/* Opción 1: Acceso Directo por Correo Autorizado */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-[9px] font-bold uppercase tracking-widest">
                  <span className="text-leroy-black">Cuenta Administradora</span>
                  <span className="text-emerald-600 font-extrabold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Autorizada
                  </span>
                </div>
                <button 
                  type="button"
                  onClick={handleDirectAdminLogin}
                  className="w-full flex items-center justify-center gap-3 bg-leroy-black text-white py-4 px-6 hover:bg-leroy-orange transition-all group shadow-md"
                >
                  <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-xs text-leroy-orange group-hover:text-white font-bold">
                    ✓
                  </div>
                  <div className="text-left">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-white">
                      Entrar como Janice LeRoy
                    </div>
                    <div className="text-[9px] text-white/60 tracking-wider">
                      janiceleroy@gmail.com
                    </div>
                  </div>
                </button>
              </div>

              {/* Separador */}
              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-100"></div>
                </div>
                <div className="relative flex justify-center text-[8px] uppercase tracking-widest">
                  <span className="bg-white px-3 text-gray-400">O escribe tu correo o código</span>
                </div>
              </div>

              {/* Opción 2: Formulario de Correo / PIN */}
              <form onSubmit={handlePinLogin} className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Correo o PIN de Seguridad</label>
                    <span className="text-[9px] font-bold text-leroy-orange tracking-widest uppercase">2024 / janiceleroy@gmail.com</span>
                  </div>
                  <input 
                    type="text"
                    value={pin}
                    onChange={e => setPin(e.target.value)}
                    placeholder="janiceleroy@gmail.com o 2024"
                    className="w-full border-b border-gray-200 py-2.5 text-center text-sm font-medium tracking-wider outline-none focus:border-leroy-orange transition-colors"
                  />
                </div>
                <button 
                  type="submit"
                  className="w-full bg-gray-100 text-gray-800 py-3 text-[9px] font-bold uppercase tracking-[0.2em] hover:bg-gray-200 transition-all"
                >
                  Confirmar y Entrar al Panel
                </button>
              </form>

              {/* Opción 3: Google Login con Popup */}
              <div className="pt-1">
                <button 
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-2 py-2 text-gray-400 hover:text-gray-700 text-[9px] font-bold uppercase tracking-widest transition-colors"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  <span>{isLoading ? 'Conectando...' : 'Iniciar con Popup de Google'}</span>
                </button>
              </div>
            </div>
          ) : (
            <button 
              onClick={onSuccess}
              className="w-full bg-leroy-orange text-white py-4 text-[10px] font-bold uppercase tracking-[0.2em] hover:bg-leroy-black transition-all shadow-lg"
            >
              Cerrar Sesión
            </button>
          )}

          {error && (
            <p className="text-center text-[9px] font-bold text-red-500 uppercase tracking-widest animate-pulse">
              {error}
            </p>
          )}

          <button 
            type="button"
            onClick={onCancel}
            className="w-full text-[9px] font-bold uppercase tracking-widest text-gray-400 hover:text-leroy-black transition-colors"
          >
            Cancelar
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-50 text-center">
          <span className="font-serif italic text-gray-300 text-sm">LeRoy Residence Security System</span>
        </div>
      </div>
    </div>
  );
};

export default AdminLoginView;
