import React, { useState, useEffect, useRef } from 'react';
import { Property, ListingType } from '../types';
import { ENV } from '../env';
import { MessageCircle, X, Sparkles, Send, ExternalLink, ChevronRight, Home, Building2, Key, PhoneCall, Check } from 'lucide-react';

interface VirtualPromoterProps {
  properties: Property[];
  onSelectProperty: (propertyId: string) => void;
}

interface Message {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  recommendedProperties?: Property[];
  timestamp: Date;
}

const AVATAR_URL = "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?q=80&w=400&auto=format&fit=crop";

const PROMOTIONAL_TAGLINES = [
  "✨ ¿Buscas casa o departamento exclusivo? Te asesoro ahora",
  "💎 Descubre las propiedades de lujo más cotizadas de la región",
  "🏡 Residencia San Pedro del Valle: Muelle privado y vista al lago",
  "💼 ¿Quieres vender tu propiedad con LeRoy Residence? Conversemos"
];

export const VirtualPromoter: React.FC<VirtualPromoterProps> = ({ properties, onSelectProperty }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'featured'>('chat');
  const [taglineIndex, setTaglineIndex] = useState(0);
  const [showBubble, setShowBubble] = useState(true);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasUnread, setHasUnread] = useState(true);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: '¡Hola! Soy **Valentina**, tu promotora y asesora inmobiliaria en **LeRoy Residence**.\n\n¿Estás buscando comprar, arrendar o deseas vender una propiedad de alta gama en San Pedro de la Paz o Concepción?',
      recommendedProperties: properties.slice(0, 2),
      timestamp: new Date()
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Rotate speech bubble taglines to catch eyes
  useEffect(() => {
    const interval = setInterval(() => {
      setTaglineIndex(prev => (prev + 1) % PROMOTIONAL_TAGLINES.length);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  // Auto-scroll chat
  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, activeTab]);

  const handleOpen = () => {
    setIsOpen(true);
    setHasUnread(false);
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputValue).trim();
    if (!query || isLoading) return;

    setInputValue('');
    const userMsg: Message = {
      id: Date.now().toString(),
      sender: 'user',
      text: query,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          history: messages.map(m => ({ sender: m.sender, text: m.text })),
          properties: properties.map(p => ({
            id: p.id,
            title: p.title,
            type: p.type,
            listingType: p.listingType,
            location: p.location,
            price: p.price,
            currency: p.currency,
            bedrooms: p.bedrooms,
            bathrooms: p.bathrooms,
            area: p.area,
            subtitle: p.subtitle
          }))
        })
      });

      const data = await response.json();
      const botReply = data.text || "Con gusto te asesoro. ¿Te gustaría agendar una visita privada con Janice LeRoy?";

      // Match recommended properties from the reply
      const lowerReply = botReply.toLowerCase();
      const matchedProps = properties.filter(p => 
        lowerReply.includes(p.title.toLowerCase()) || 
        (p.subtitle && lowerReply.includes(p.subtitle.toLowerCase().slice(0, 15))) ||
        (query.toLowerCase().includes('san pedro') && p.location.toLowerCase().includes('san pedro')) ||
        (query.toLowerCase().includes('concep') && p.location.toLowerCase().includes('concep')) ||
        (query.toLowerCase().includes('arriendo') && (p.listingType === ListingType.RENT || String(p.listingType).toLowerCase() === 'rent'))
      ).slice(0, 2);

      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'bot',
        text: botReply,
        recommendedProperties: matchedProps.length > 0 ? matchedProps : undefined,
        timestamp: new Date()
      };

      setMessages(prev => [...prev, botMsg]);
    } catch (err) {
      console.error('Error contacting assistant:', err);
      // Fallback response
      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'bot',
        text: '¡Excelente consulta! En LeRoy Residence disponemos de opciones exclusivas. Te invito a conversar directamente con Janice LeRoy por WhatsApp para coordinar una visita personalizada.',
        recommendedProperties: properties.slice(0, 2),
        timestamp: new Date()
      };
      setMessages(prev => [...prev, botMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickPrompt = (promptText: string) => {
    handleSendMessage(promptText);
  };

  return (
    <>
      {/* --- BOTÓN FLOTANTE Y GLOBO LLAMATIVO (MUY VISTO) --- */}
      <div className="fixed bottom-6 right-20 md:right-24 z-[140] flex items-end gap-3 pointer-events-auto">
        {/* Globo llamativo con efecto de pulso (Speech Bubble) */}
        {!isOpen && showBubble && (
          <div 
            onClick={handleOpen}
            className="group cursor-pointer bg-white/95 backdrop-blur-md text-leroy-black px-4 py-2.5 rounded-2xl shadow-2xl border border-gray-200/80 max-w-[260px] md:max-w-xs animate-fadeIn hover:scale-105 transition-all duration-300 relative"
          >
            <div className="flex items-center gap-1.5 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              <span className="text-[9px] font-black uppercase tracking-wider text-leroy-orange">
                Promotora Virtual LeRoy
              </span>
              <button 
                onClick={(e) => { e.stopPropagation(); setShowBubble(false); }}
                className="ml-auto text-gray-400 hover:text-gray-700 p-0.5 rounded"
                title="Cerrar globo"
              >
                <X size={11} />
              </button>
            </div>
            <p className="text-[11px] font-medium leading-snug text-gray-800">
              {PROMOTIONAL_TAGLINES[taglineIndex]}
            </p>
            <div className="mt-1 flex items-center justify-between text-[8px] font-bold uppercase tracking-widest text-leroy-orange">
              <span>Clic para asesorarte</span>
              <ChevronRight size={10} className="group-hover:translate-x-1 transition-transform" />
            </div>

            {/* Triangulito del globo hacia el avatar */}
            <div className="absolute -right-2 bottom-4 w-0 h-0 border-t-8 border-t-transparent border-b-8 border-b-transparent border-l-8 border-l-white/95"></div>
          </div>
        )}

        {/* Avatar Flotante con Borde Dorado/Naranja Animado */}
        {!isOpen && (
          <button
            onClick={handleOpen}
            className="relative w-14 h-14 md:w-16 md:h-16 rounded-full overflow-hidden shadow-2xl ring-2 ring-leroy-orange ring-offset-2 ring-offset-white hover:scale-110 active:scale-95 transition-all duration-300 group focus:outline-none"
            aria-label="Abrir Asistente y Promotora Virtual"
          >
            <img 
              src={AVATAR_URL} 
              alt="Valentina - Promotora Virtual" 
              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
            />
            {/* Halo de brillo */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent"></div>
            
            {/* Badge de estado en línea */}
            <span className="absolute bottom-1 right-1 w-3.5 h-3.5 bg-emerald-500 border-2 border-white rounded-full"></span>

            {/* Notificación parpadeante si hay no leídos */}
            {hasUnread && (
              <span className="absolute -top-1 -right-1 bg-leroy-orange text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center border-2 border-white shadow-lg animate-bounce">
                1
              </span>
            )}
          </button>
        )}
      </div>

      {/* --- PANEL / MODAL DE LA PROMOTORA VIRTUAL --- */}
      {isOpen && (
        <div className="fixed bottom-6 right-4 md:right-8 z-[160] w-[92vw] sm:w-[410px] h-[580px] max-h-[85vh] bg-white rounded-2xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden animate-fadeIn">
          {/* Cabecera de Lujo */}
          <div className="bg-gradient-to-r from-leroy-black via-[#1a1a1a] to-leroy-black p-4 text-white flex items-center justify-between border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative w-11 h-11 rounded-full overflow-hidden ring-2 ring-leroy-orange ring-offset-1 ring-offset-black">
                <img src={AVATAR_URL} alt="Valentina" className="w-full h-full object-cover" />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border border-black rounded-full"></span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-serif text-base font-bold text-white tracking-wide">Valentina</h3>
                  <span className="bg-leroy-orange text-white text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded">
                    LeRoy AI
                  </span>
                </div>
                <p className="text-[10px] text-gray-300 font-medium">Promotora & Asesora Exclusiva</p>
              </div>
            </div>

            <button 
              onClick={() => setIsOpen(false)}
              className="text-white/70 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors"
              title="Minimizar promotora"
            >
              <X size={18} />
            </button>
          </div>

          {/* Selector de Pestañas: Chat vs Propiedades Destacadas */}
          <div className="flex border-b border-gray-100 bg-gray-50/80 text-[10px] font-bold uppercase tracking-widest shrink-0">
            <button 
              onClick={() => setActiveTab('chat')}
              className={`flex-1 py-2.5 flex items-center justify-center gap-2 border-b-2 transition-all ${
                activeTab === 'chat' 
                  ? 'border-leroy-orange text-leroy-orange bg-white' 
                  : 'border-transparent text-gray-400 hover:text-gray-700'
              }`}
            >
              <MessageCircle size={13} />
              <span>Asesora en Vivo</span>
            </button>
            <button 
              onClick={() => setActiveTab('featured')}
              className={`flex-1 py-2.5 flex items-center justify-center gap-2 border-b-2 transition-all ${
                activeTab === 'featured' 
                  ? 'border-leroy-orange text-leroy-orange bg-white' 
                  : 'border-transparent text-gray-400 hover:text-gray-700'
              }`}
            >
              <Sparkles size={13} />
              <span>Destacadas ({properties.length})</span>
            </button>
          </div>

          {/* CONTENIDO 1: CHAT CON ASESORA */}
          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Mensajes */}
              <div className="flex-1 p-4 overflow-y-auto space-y-4 text-sm bg-[#fafafa]">
                {messages.map(msg => (
                  <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                    <div 
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed shadow-sm ${
                        msg.sender === 'user' 
                          ? 'bg-leroy-black text-white rounded-br-sm' 
                          : 'bg-white text-gray-800 border border-gray-100 rounded-bl-sm'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text.replace(/\*\*(.*?)\*\*/g, '$1')}</p>

                      {/* Tarjetas de propiedades recomendadas dentro del chat */}
                      {msg.recommendedProperties && msg.recommendedProperties.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-gray-100 space-y-2">
                          <p className="text-[9px] font-bold uppercase tracking-widest text-leroy-orange">
                            Propiedades Sugeridas:
                          </p>
                          {msg.recommendedProperties.map(prop => (
                            <div 
                              key={prop.id}
                              onClick={() => {
                                onSelectProperty(prop.id);
                                setIsOpen(false);
                              }}
                              className="group flex gap-2.5 bg-gray-50 hover:bg-orange-50/50 p-2 rounded-xl border border-gray-200/70 cursor-pointer transition-all hover:scale-[1.01]"
                            >
                              <img 
                                src={prop.imageUrl} 
                                alt={prop.title} 
                                className="w-16 h-14 object-cover rounded-lg shrink-0" 
                              />
                              <div className="flex-1 min-w-0">
                                <h4 className="font-serif text-[12px] font-bold text-gray-900 truncate group-hover:text-leroy-orange">
                                  {prop.title}
                                </h4>
                                <p className="text-[10px] text-gray-500 truncate">{prop.location}</p>
                                <div className="flex items-center justify-between mt-1">
                                  <span className="text-[11px] font-black text-leroy-black">
                                    {prop.price.toLocaleString('es-CL')} {prop.currency}
                                  </span>
                                  <span className="text-[9px] font-bold text-leroy-orange uppercase flex items-center gap-0.5">
                                    Ver Ficha <ChevronRight size={10} />
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] text-gray-400 mt-1 px-1">
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex items-center gap-2 bg-white px-4 py-2.5 rounded-2xl border border-gray-100 w-fit shadow-sm">
                    <span className="w-2 h-2 rounded-full bg-leroy-orange animate-bounce"></span>
                    <span className="w-2 h-2 rounded-full bg-leroy-orange animate-bounce [animation-delay:0.2s]"></span>
                    <span className="w-2 h-2 rounded-full bg-leroy-orange animate-bounce [animation-delay:0.4s]"></span>
                    <span className="text-[10px] text-gray-400 font-medium ml-1">Valentina está buscando las mejores opciones...</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Botones de preguntas rápidas (Chips) */}
              <div className="px-3 py-2 bg-white border-t border-gray-100 flex gap-1.5 overflow-x-auto shrink-0 no-scrollbar">
                <button 
                  onClick={() => handleQuickPrompt("¿Qué casas tienen en venta en San Pedro de la Paz?")}
                  className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                >
                  🏡 Casas San Pedro
                </button>
                <button 
                  onClick={() => handleQuickPrompt("Muéstrame departamentos y penthouses en Concepción")}
                  className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                >
                  🏙️ Penthouses Concepción
                </button>
                <button 
                  onClick={() => handleQuickPrompt("¿Tienen propiedades en arriendo?")}
                  className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                >
                  🔑 En Arriendo
                </button>
                <button 
                  onClick={() => handleQuickPrompt("Quiero vender mi propiedad, ¿cómo me asesora LeRoy Residence?")}
                  className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                >
                  💼 Vender mi Propiedad
                </button>
              </div>

              {/* Input de Mensaje */}
              <form 
                onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} 
                className="p-3 bg-white border-t border-gray-100 flex gap-2 shrink-0"
              >
                <input 
                  type="text" 
                  value={inputValue}
                  onChange={e => setInputValue(e.target.value)}
                  placeholder="Pregúntale a Valentina (ej: casa con piscina)..."
                  className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs text-gray-800 outline-none focus:border-leroy-orange focus:bg-white transition-all"
                />
                <button 
                  type="submit"
                  disabled={!inputValue.trim() || isLoading}
                  className="w-10 h-10 rounded-xl bg-leroy-black hover:bg-leroy-orange text-white flex items-center justify-center transition-colors disabled:opacity-40 shrink-0"
                >
                  <Send size={15} />
                </button>
              </form>
            </div>
          )}

          {/* CONTENIDO 2: CATÁLOGO DE PUBLICACIONES DESTACADAS */}
          {activeTab === 'featured' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#fafafa]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                  Selección Exclusiva de Janice LeRoy
                </span>
                <span className="text-[9px] text-leroy-orange font-bold uppercase">
                  {properties.length} Propiedades
                </span>
              </div>

              {properties.map(prop => (
                <div 
                  key={prop.id}
                  onClick={() => {
                    onSelectProperty(prop.id);
                    setIsOpen(false);
                  }}
                  className="group bg-white rounded-xl overflow-hidden border border-gray-100 shadow-sm hover:shadow-md cursor-pointer transition-all hover:scale-[1.01]"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden">
                    <img 
                      src={prop.imageUrl} 
                      alt={prop.title} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    />
                    <div className="absolute top-2 left-2 bg-leroy-black/80 backdrop-blur-md text-white text-[8px] font-bold uppercase tracking-widest px-2 py-0.5 rounded">
                      {(prop.listingType === ListingType.RENT || String(prop.listingType).toLowerCase() === 'rent') ? 'En Arriendo' : 'En Venta'}
                    </div>
                    <div className="absolute bottom-2 right-2 bg-leroy-orange text-white text-[11px] font-black px-2.5 py-1 rounded shadow">
                      {prop.price.toLocaleString('es-CL')} {prop.currency}
                    </div>
                  </div>
                  <div className="p-3">
                    <h4 className="font-serif text-sm font-bold text-gray-900 group-hover:text-leroy-orange transition-colors">
                      {prop.title}
                    </h4>
                    <p className="text-[11px] text-gray-500 mt-0.5">{prop.location}</p>
                    <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-600 font-medium">
                      <span>{prop.bedrooms} Dorm.</span>
                      <span>•</span>
                      <span>{prop.bathrooms} Baños</span>
                      <span>•</span>
                      <span>{prop.area} m²</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Footer de Contacto Directo con Janice LeRoy y Redes */}
          <div className="p-3 bg-gray-50 border-t border-gray-100 shrink-0 space-y-2">
            <a 
              href="https://wa.me/56994443591?text=Hola%20Janice,%20estoy%20en%20la%20web%20de%20LeRoy%20Residence%20y%20me%20gustar%C3%ADa%20asesorarme%20sobre%20sus%20propiedades."
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1ebd5a] text-white py-2.5 px-4 rounded-xl text-[10px] font-bold uppercase tracking-widest shadow-md transition-all hover:scale-[1.01]"
            >
              <PhoneCall size={14} />
              <span>Contactar a Janice LeRoy por WhatsApp</span>
            </a>
            
            <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-widest px-1 text-gray-500">
              <a 
                href={ENV.FACEBOOK_URL} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="flex items-center gap-1.5 hover:text-blue-600 transition-colors"
              >
                <svg className="w-3.5 h-3.5 text-blue-600" fill="currentColor" viewBox="0 0 24 24"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                <span>{ENV.FACEBOOK_NAME}</span>
              </a>
              <a 
                href={ENV.INSTAGRAM_URL} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="flex items-center gap-1.5 hover:text-pink-600 transition-colors"
              >
                <span>Instagram {ENV.INSTAGRAM_HANDLE}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
