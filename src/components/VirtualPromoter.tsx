import React, { useState, useEffect, useRef } from 'react';
import { Property, PropertyType, ListingType } from '../types';
import { ENV } from '../env';
import { 
  MessageCircle, 
  X, 
  Sparkles, 
  Send, 
  ChevronRight, 
  PhoneCall, 
  Minus,
  Calendar,
  Building2,
  ChevronDown
} from 'lucide-react';

interface VirtualPromoterProps {
  properties: Property[];
  onSelectProperty: (propertyId: string) => void;
  currentView?: 'home' | 'real_estate' | 'admin' | 'detail';
  currentProperty?: Property | null;
}

interface Message {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  recommendedProperties?: Property[];
  timestamp: Date;
}

const AVATAR_URL = "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?q=80&w=400&auto=format&fit=crop";

export const VirtualPromoter: React.FC<VirtualPromoterProps> = ({ 
  properties, 
  onSelectProperty,
  currentView = 'home',
  currentProperty
}) => {
  // 1. Aparición diferida: no aparece de inmediato, espera 4.5 segundos tras cargar la web
  const [hasAppeared, setHasAppeared] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isCompletelyMinimized, setIsCompletelyMinimized] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'featured'>('chat');
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  // 2. Globo contextual: solo se muestra de forma sutil cuando se revisa una propiedad o con auto-cierre
  const [showPropertyBubble, setShowPropertyBubble] = useState(false);
  const lastPromptedPropertyId = useRef<string | null>(null);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: '¡Hola! Soy **Valentina**, tu promotora y asesora inmobiliaria en **LeRoy Residence**.\n\n¿Estás buscando comprar, arrendar o deseas vender casas, departamentos, locales comerciales, bodegas o terrenos en San Pedro de la Paz, Concepción o Talcahuano?',
      recommendedProperties: properties.slice(0, 2),
      timestamp: new Date()
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Temporizador para aparición inicial no intrusiva (4.5 segundos)
  useEffect(() => {
    const timer = setTimeout(() => {
      setHasAppeared(true);
    }, 4500);
    return () => clearTimeout(timer);
  }, []);

  // 3. Activación especial al revisar una propiedad
  useEffect(() => {
    if (currentView === 'detail' && currentProperty) {
      // Si el usuario entra a ver una propiedad, después de 3.5 segundos mostramos una invitación sutil
      const timer = setTimeout(() => {
        setShowPropertyBubble(true);
        setHasUnread(true);
      }, 3500);

      // El globo se oculta automáticamente a los 9 segundos para NO tapar contenido si el usuario no hace clic
      const autoHideTimer = setTimeout(() => {
        setShowPropertyBubble(false);
      }, 12500);

      // Si el chat ya estaba abierto o se abre, agregamos un saludo contextualizado a esa propiedad
      if (lastPromptedPropertyId.current !== currentProperty.id) {
        lastPromptedPropertyId.current = currentProperty.id;
        
        const propertyWelcomeMsg: Message = {
          id: `property-context-${currentProperty.id}-${Date.now()}`,
          sender: 'bot',
          text: `Veo que estás revisando **${currentProperty.title}** en ${currentProperty.location} (${currentProperty.price.toLocaleString('es-CL')} ${currentProperty.currency}).\n\n¿Te gustaría coordinar una visita privada con Janice LeRoy o conocer detalles exclusivos de esta propiedad?`,
          recommendedProperties: [currentProperty],
          timestamp: new Date()
        };

        setMessages(prev => [...prev, propertyWelcomeMsg]);
      }

      return () => {
        clearTimeout(timer);
        clearTimeout(autoHideTimer);
      };
    } else {
      setShowPropertyBubble(false);
    }
  }, [currentView, currentProperty?.id]);

  // Auto-scroll chat
  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, activeTab]);

  const handleOpen = () => {
    setIsOpen(true);
    setShowPropertyBubble(false);
    setHasUnread(false);
  };

  const handleMinimize = () => {
    setIsOpen(false);
  };

  const handleHideCompletely = () => {
    setIsOpen(false);
    setShowPropertyBubble(false);
    setIsCompletelyMinimized(true);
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
      // Preparamos contexto enriquecido si el usuario está viendo una propiedad
      const contextPrefix = (currentView === 'detail' && currentProperty)
        ? `[El cliente está viendo actualmente la propiedad: ${currentProperty.title} en ${currentProperty.location}, precio ${currentProperty.price} ${currentProperty.currency}]. Consulta: `
        : '';

      const response = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `${contextPrefix}${query}`,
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

      // Vincular propiedades recomendadas
      const lowerReply = botReply.toLowerCase();
      const matchedProps = properties.filter(p => 
        lowerReply.includes(p.title.toLowerCase()) || 
        (p.subtitle && lowerReply.includes(p.subtitle.toLowerCase().slice(0, 15))) ||
        (query.toLowerCase().includes('san pedro') && p.location.toLowerCase().includes('san pedro')) ||
        (query.toLowerCase().includes('concep') && p.location.toLowerCase().includes('concep')) ||
        (query.toLowerCase().includes('talcahuano') && p.location.toLowerCase().includes('talcahuano')) ||
        (query.toLowerCase().includes('bodega') && (p.type === PropertyType.WAREHOUSE || String(p.type).toLowerCase().includes('bodega'))) ||
        ((query.toLowerCase().includes('local') || query.toLowerCase().includes('comercial')) && (p.type === PropertyType.COMMERCIAL || String(p.type).toLowerCase().includes('local'))) ||
        (query.toLowerCase().includes('arriendo') && (p.listingType === ListingType.RENT || String(p.listingType).toLowerCase() === 'rent'))
      ).slice(0, 2);

      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'bot',
        text: botReply,
        recommendedProperties: matchedProps.length > 0 ? matchedProps : (currentProperty ? [currentProperty] : undefined),
        timestamp: new Date()
      };

      setMessages(prev => [...prev, botMsg]);
    } catch (err) {
      console.error('Error contacting assistant:', err);
      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'bot',
        text: '¡Excelente consulta! En LeRoy Residence disponemos de opciones exclusivas. Te invito a conversar directamente con Janice LeRoy por WhatsApp para coordinar una visita personalizada.',
        recommendedProperties: currentProperty ? [currentProperty] : properties.slice(0, 2),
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

  // En la vista de administración nunca mostramos el asistente flotante para evitar distracciones
  if (currentView === 'admin' || !hasAppeared) {
    return null;
  }

  // Si el usuario decidió minimizarlo completamente para despejar 100% las publicaciones
  if (isCompletelyMinimized) {
    return (
      <button 
        onClick={() => setIsCompletelyMinimized(false)}
        className="fixed bottom-6 right-20 md:right-24 z-[140] bg-white/95 hover:bg-white text-leroy-black border border-gray-200/90 shadow-md hover:shadow-xl hover:border-leroy-orange px-3 py-1.5 rounded-full flex items-center gap-1.5 transition-all text-[9px] font-bold uppercase tracking-wider group animate-fadeIn"
        title="Abrir Asistente Valentina"
      >
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        <span className="text-gray-700 group-hover:text-leroy-orange transition-colors">Asesora IA</span>
        <ChevronRight size={10} className="text-gray-400 group-hover:translate-x-0.5 transition-transform" />
      </button>
    );
  }

  return (
    <>
      {/* --- BOTÓN FLOTANTE DISCRETO (No tapa publicaciones) --- */}
      <div className="fixed bottom-6 right-20 md:right-24 z-[140] flex items-end gap-2.5 pointer-events-auto">
        {/* Globo Contextual Inteligente (Solo aparece al ver una propiedad o brevemente) */}
        {!isOpen && showPropertyBubble && currentProperty && (
          <div 
            onClick={handleOpen}
            className="group cursor-pointer bg-white/95 backdrop-blur-md text-leroy-black px-3.5 py-2 rounded-xl shadow-xl border border-leroy-orange/30 max-w-[230px] md:max-w-[260px] animate-fadeIn hover:scale-[1.02] transition-all relative"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <div className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                <span className="text-[8px] font-bold uppercase tracking-wider text-leroy-orange">
                  Valentina · Asesora LeRoy
                </span>
              </div>
              <button 
                onClick={(e) => { e.stopPropagation(); setShowPropertyBubble(false); }}
                className="text-gray-400 hover:text-gray-700 p-0.5 rounded"
                title="Cerrar aviso"
              >
                <X size={10} />
              </button>
            </div>
            <p className="text-[10px] font-medium leading-snug text-gray-800 line-clamp-2">
              ¿Te interesa <strong className="text-leroy-black">{currentProperty.title}</strong>? Haz clic para agendar una visita privada.
            </p>
            <div className="mt-1 flex items-center justify-between text-[8px] font-bold uppercase tracking-widest text-leroy-orange">
              <span>Asesorarme ahora</span>
              <ChevronRight size={10} className="group-hover:translate-x-1 transition-transform" />
            </div>

            {/* Flecha hacia el avatar */}
            <div className="absolute -right-1.5 bottom-3.5 w-0 h-0 border-t-6 border-t-transparent border-b-6 border-b-transparent border-l-6 border-l-white/95"></div>
          </div>
        )}

        {/* Botón flotante compacto con avatar */}
        {!isOpen && (
          <div className="relative flex items-center">
            <button
              onClick={handleOpen}
              className="relative w-12 h-12 md:w-13 md:h-13 rounded-full overflow-hidden shadow-xl ring-2 ring-leroy-orange/80 ring-offset-2 ring-offset-white hover:scale-105 active:scale-95 transition-all duration-300 group focus:outline-none bg-leroy-black"
              aria-label="Abrir Asistente y Promotora Virtual Valentina"
              title="Abrir Asesora Virtual Valentina"
            >
              <img 
                src={AVATAR_URL} 
                alt="Valentina - Promotora Virtual" 
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
              />
              
              {/* Badge de estado en línea */}
              <span className="absolute bottom-0.5 right-0.5 w-3 h-3 bg-emerald-500 border-2 border-white rounded-full"></span>

              {/* Notificación si hay atención sobre propiedad */}
              {hasUnread && (
                <span className="absolute -top-0.5 -right-0.5 bg-leroy-orange text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center border-2 border-white shadow">
                  1
                </span>
              )}
            </button>

            {/* Botón discreto para minimizar/ocultar a nivel pestaña si el usuario no desea ver el avatar */}
            <button 
              onClick={handleHideCompletely}
              className="absolute -top-2 -left-2 bg-white text-gray-400 hover:text-leroy-black border border-gray-200 rounded-full w-4 h-4 flex items-center justify-center shadow hover:scale-110 transition-all opacity-0 group-hover:opacity-100 hover:opacity-100"
              title="Minimizar a la barra inferior"
              aria-label="Minimizar asistente"
            >
              <Minus size={9} />
            </button>
          </div>
        )}
      </div>

      {/* --- PANEL / MODAL DE LA PROMOTORA VIRTUAL --- */}
      {isOpen && (
        <div className="fixed bottom-6 right-4 md:right-8 z-[160] w-[92vw] sm:w-[400px] h-[560px] max-h-[82vh] bg-white rounded-2xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden animate-fadeIn">
          {/* Cabecera de Lujo */}
          <div className="bg-gradient-to-r from-leroy-black via-[#1a1a1a] to-leroy-black px-4 py-3 text-white flex items-center justify-between border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="relative w-9 h-9 rounded-full overflow-hidden ring-2 ring-leroy-orange ring-offset-1 ring-offset-black">
                <img src={AVATAR_URL} alt="Valentina" className="w-full h-full object-cover" />
                <span className="absolute bottom-0 right-0 w-2 h-2 bg-emerald-500 border border-black rounded-full"></span>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-serif text-sm font-bold text-white tracking-wide">Valentina</h3>
                  <span className="bg-leroy-orange text-white text-[7px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded">
                    LeRoy AI
                  </span>
                </div>
                <p className="text-[9px] text-gray-300 font-medium">Asesora & Promotora Exclusiva</p>
              </div>
            </div>

            {/* Botones de acción: Minimizar y Cerrar */}
            <div className="flex items-center gap-1">
              <button 
                onClick={handleMinimize}
                className="text-white/70 hover:text-white p-1 rounded-md hover:bg-white/10 transition-colors"
                title="Minimizar ventana"
                aria-label="Minimizar"
              >
                <Minus size={16} />
              </button>
              <button 
                onClick={handleMinimize}
                className="text-white/70 hover:text-white p-1 rounded-md hover:bg-white/10 transition-colors"
                title="Cerrar"
                aria-label="Cerrar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Banner contextual si se está revisando una propiedad */}
          {currentProperty && currentView === 'detail' && (
            <div className="bg-orange-50/90 border-b border-orange-100 px-3.5 py-1.5 flex items-center justify-between text-[9px] text-gray-700 shrink-0">
              <div className="flex items-center gap-1.5 truncate">
                <Building2 size={12} className="text-leroy-orange shrink-0" />
                <span className="truncate">Propiedad actual: <strong>{currentProperty.title}</strong></span>
              </div>
              <span className="text-leroy-orange font-bold uppercase tracking-wider shrink-0 ml-2">
                {currentProperty.price.toLocaleString('es-CL')} {currentProperty.currency}
              </span>
            </div>
          )}

          {/* Selector de Pestañas: Chat vs Propiedades Destacadas */}
          <div className="flex border-b border-gray-100 bg-gray-50/80 text-[9px] font-bold uppercase tracking-widest shrink-0">
            <button 
              onClick={() => setActiveTab('chat')}
              className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
                activeTab === 'chat' 
                  ? 'border-leroy-orange text-leroy-orange bg-white' 
                  : 'border-transparent text-gray-400 hover:text-gray-700'
              }`}
            >
              <MessageCircle size={12} />
              <span>Asesora en Vivo</span>
            </button>
            <button 
              onClick={() => setActiveTab('featured')}
              className={`flex-1 py-2 flex items-center justify-center gap-1.5 border-b-2 transition-all ${
                activeTab === 'featured' 
                  ? 'border-leroy-orange text-leroy-orange bg-white' 
                  : 'border-transparent text-gray-400 hover:text-gray-700'
              }`}
            >
              <Sparkles size={12} />
              <span>Catálogo ({properties.length})</span>
            </button>
          </div>

          {/* CONTENIDO 1: CHAT CON ASESORA */}
          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              {/* Mensajes */}
              <div className="flex-1 p-3.5 overflow-y-auto space-y-3.5 text-xs bg-[#fafafa]">
                {messages.map(msg => (
                  <div key={msg.id} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                    <div 
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[12px] leading-relaxed shadow-sm ${
                        msg.sender === 'user' 
                          ? 'bg-leroy-black text-white rounded-br-sm' 
                          : 'bg-white text-gray-800 border border-gray-100 rounded-bl-sm'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text.replace(/\*\*(.*?)\*\*/g, '$1')}</p>

                      {/* Tarjetas de propiedades sugeridas dentro del chat */}
                      {msg.recommendedProperties && msg.recommendedProperties.length > 0 && (
                        <div className="mt-2.5 pt-2.5 border-t border-gray-100 space-y-2">
                          <p className="text-[8px] font-bold uppercase tracking-widest text-leroy-orange">
                            Propiedades Sugeridas:
                          </p>
                          {msg.recommendedProperties.map(prop => (
                            <div 
                              key={prop.id}
                              onClick={() => {
                                onSelectProperty(prop.id);
                                setIsOpen(false);
                              }}
                              className="group flex gap-2 bg-gray-50 hover:bg-orange-50/50 p-1.5 rounded-xl border border-gray-200/70 cursor-pointer transition-all hover:scale-[1.01]"
                            >
                              <img src={prop.imageUrl} alt={prop.title} className="w-12 h-12 rounded-lg object-cover" />
                              <div className="flex-1 min-w-0">
                                <p className="text-[11px] font-bold text-gray-900 truncate group-hover:text-leroy-orange">
                                  {prop.title}
                                </p>
                                <p className="text-[10px] text-gray-500 truncate">{prop.location}</p>
                                <p className="text-[10px] font-bold text-leroy-orange">
                                  {prop.price.toLocaleString('es-CL')} {prop.currency}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="text-[8px] text-gray-400 mt-1 px-1">
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex items-center gap-2 bg-white px-3.5 py-2 rounded-2xl border border-gray-100 w-fit shadow-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-leroy-orange animate-bounce"></span>
                    <span className="w-1.5 h-1.5 rounded-full bg-leroy-orange animate-bounce [animation-delay:0.2s]"></span>
                    <span className="w-1.5 h-1.5 rounded-full bg-leroy-orange animate-bounce [animation-delay:0.4s]"></span>
                    <span className="text-[9px] text-gray-400 font-medium ml-1">Valentina está consultando...</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Botones de preguntas rápidas (Chips dinámicos contextuales) */}
              <div className="px-2.5 py-2 bg-white border-t border-gray-100 flex gap-1.5 overflow-x-auto shrink-0 no-scrollbar">
                {currentProperty && currentView === 'detail' ? (
                  <>
                    <button 
                      onClick={() => handleQuickPrompt(`Quiero agendar una visita privada para conocer ${currentProperty.title}`)}
                      className="px-2.5 py-1 rounded-full bg-orange-50 hover:bg-leroy-orange hover:text-white border border-leroy-orange/40 text-[9px] font-bold uppercase tracking-wider text-leroy-orange whitespace-nowrap transition-all flex items-center gap-1"
                    >
                      <Calendar size={11} />
                      Agendar Visita
                    </button>
                    <button 
                      onClick={() => handleQuickPrompt(`¿Cuáles son los gastos comunes y condiciones de venta para ${currentProperty.title}?`)}
                      className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                    >
                      💰 Consultar Condiciones
                    </button>
                    <button 
                      onClick={() => handleQuickPrompt(`¿Tienen otras propiedades similares a ${currentProperty.title} en ${currentProperty.location}?`)}
                      className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                    >
                      🏡 Similares en la zona
                    </button>
                  </>
                ) : (
                  <>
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
                      onClick={() => handleQuickPrompt("¿Tienen bodegas o centros logísticos disponibles?")}
                      className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                    >
                      📦 Bodegas Talcahuano
                    </button>
                    <button 
                      onClick={() => handleQuickPrompt("¿Tienen locales comerciales disponibles?")}
                      className="px-2.5 py-1 rounded-full bg-gray-50 hover:bg-orange-50 hover:border-leroy-orange border border-gray-200 text-[9px] font-bold uppercase tracking-wider text-gray-700 whitespace-nowrap transition-all"
                    >
                      🏪 Locales Comerciales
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
                  </>
                )}
              </div>

              {/* Input de Mensaje */}
              <form 
                onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }} 
                className="p-2.5 bg-white border-t border-gray-100 flex gap-2 shrink-0"
              >
                <input 
                  type="text" 
                  value={inputValue}
                  onChange={e => setInputValue(e.target.value)}
                  placeholder={currentProperty && currentView === 'detail' ? `Preguntar sobre ${currentProperty.title.slice(0, 25)}...` : "Pregúntale a Valentina (ej: casa con piscina)..."}
                  className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-800 outline-none focus:border-leroy-orange focus:bg-white transition-all"
                />
                <button 
                  type="submit"
                  disabled={!inputValue.trim() || isLoading}
                  className="w-9 h-9 rounded-xl bg-leroy-black hover:bg-leroy-orange text-white flex items-center justify-center transition-colors disabled:opacity-40 shrink-0"
                  aria-label="Enviar mensaje"
                >
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}

          {/* CONTENIDO 2: CATÁLOGO DE PUBLICACIONES DESTACADAS */}
          {activeTab === 'featured' && (
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#fafafa]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9px] font-bold uppercase tracking-widest text-gray-400">
                  Selección Exclusiva de Janice LeRoy
                </span>
                <span className="text-[8px] text-leroy-orange font-bold uppercase">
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
                    <div className="absolute top-2 left-2 bg-leroy-black/80 backdrop-blur-md text-white text-[7px] font-bold uppercase tracking-widest px-2 py-0.5 rounded">
                      {(prop.listingType === ListingType.RENT || String(prop.listingType).toLowerCase() === 'rent') ? 'En Arriendo' : 'En Venta'}
                    </div>
                    <div className="absolute bottom-2 right-2 bg-leroy-orange text-white text-[10px] font-black px-2 py-0.5 rounded shadow">
                      {prop.price.toLocaleString('es-CL')} {prop.currency}
                    </div>
                  </div>
                  <div className="p-2.5">
                    <h4 className="font-serif text-xs font-bold text-gray-900 group-hover:text-leroy-orange transition-colors">
                      {prop.title}
                    </h4>
                    <p className="text-[10px] text-gray-500 mt-0.5">{prop.location}</p>
                    <div className="flex items-center gap-2 mt-1.5 text-[9px] text-gray-600 font-medium">
                      {prop.bedrooms > 0 && <span>{prop.bedrooms} Dorm. •</span>}
                      {prop.bathrooms > 0 && <span>{prop.bathrooms} Baños •</span>}
                      <span>{prop.area} m²</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Footer de Contacto Directo con Janice LeRoy */}
          <div className="p-2.5 bg-gray-50 border-t border-gray-100 shrink-0 space-y-1.5">
            <a 
              href={`https://wa.me/56994443591?text=${encodeURIComponent(
                currentProperty && currentView === 'detail'
                  ? `Hola Janice, estoy viendo la propiedad "${currentProperty.title}" en la web y me gustaría coordinar una visita privada.`
                  : 'Hola Janice, estoy en la web de LeRoy Residence y me gustaría asesorarme sobre sus propiedades.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-1.5 bg-[#25D366] hover:bg-[#1ebd5a] text-white py-2 px-3 rounded-xl text-[9px] font-bold uppercase tracking-widest shadow transition-all hover:scale-[1.01]"
            >
              <PhoneCall size={13} />
              <span>Contactar a Janice LeRoy por WhatsApp</span>
            </a>
            
            <div className="flex items-center justify-between text-[8px] font-bold uppercase tracking-widest px-1 text-gray-400">
              <a 
                href={ENV.FACEBOOK_URL} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="hover:text-blue-600 transition-colors"
              >
                Facebook
              </a>
              <button 
                onClick={handleHideCompletely}
                className="hover:text-leroy-black underline underline-offset-2 transition-colors"
              >
                Ocultar asistente
              </button>
              <a 
                href={ENV.INSTAGRAM_URL} 
                target="_blank" 
                rel="noopener noreferrer" 
                className="hover:text-pink-600 transition-colors"
              >
                Instagram
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
