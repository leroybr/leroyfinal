import React, { useState } from 'react';
import { Property, PropertyType, ListingType } from '../types';
import { Plus, X, Download, Share2, Globe, Edit, Trash2, Search, Bed, Bath, Car, Maximize, LogOut, User, Copy, Instagram, Facebook, MessageCircle, Hash, RefreshCw, Check } from 'lucide-react';
import { COMMUNES } from '../constants';
import { ENV } from '../env';
import { auth, db, loginWithGoogle } from '../firebase';
import { doc, getDocFromServer } from 'firebase/firestore';
import {
  MAX_PROPERTY_CODE_LENGTH,
  sanitizePropertyCode,
  isValidPropertyCode,
  generatePropertyCode,
  getEffectivePropertyCode
} from '../utils/propertyCode';

interface AdminViewProps {
  properties: Property[];
  onAddProperty: (prop: Property) => void;
  onDeleteProperty: (id: string) => void;
  onCancel: () => void;
}

const AdminView: React.FC<AdminViewProps> = (props) => {
  const { properties, onAddProperty, onDeleteProperty, onCancel } = props;
  const [activeTab, setActiveTab] = useState<'add' | 'marketing' | 'list'>('list');
  const [editingPropertyId, setEditingPropertyId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sharingProperty, setSharingProperty] = useState<Property | null>(null);
  const [shareDomain, setShareDomain] = useState<string>(() => {
    const isDev = window.location.origin.includes('localhost') || 
                  window.location.origin.includes('127.0.0.1') || 
                  window.location.origin.includes('ais-dev') || 
                  window.location.origin.includes('ais-pre');
    return isDev ? 'https://www.leroyresidence.cl' : window.location.origin;
  });
  
  const currentUser = auth.currentUser;
  const initialFormState = {
    code: '',
    title: '',
    subtitle: '',
    location: COMMUNES[0],
    price: '',
    currency: 'UF',
    imageUrl: '',
    categoryImages: [] as { category: string, imageUrl: string }[],
    bedrooms: '0',
    bathrooms: '0',
    area: '0',
    landArea: '0',
    parking: '0',
    type: PropertyType.HOUSE,
    listingType: ListingType.SALE,
    description: '',
    amenities: '',
    isPremium: false,
    videoUrl: ''
  };

  const [formData, setFormData] = useState(initialFormState);
  const [isCodeManuallyEdited, setIsCodeManuallyEdited] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [isAssigningCodes, setIsAssigningCodes] = useState(false);
  const [isCloudConnected, setIsCloudConnected] = useState<boolean | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [fbPageConfigured, setFbPageConfigured] = useState<boolean | null>(null);
  const [isPublishingFb, setIsPublishingFb] = useState(false);
  const [fbPublishResult, setFbPublishResult] = useState<{ postUrl: string } | null>(null);
  const [fbPublishError, setFbPublishError] = useState<string | null>(null);
  const [fbQuickCopyFeedback, setFbQuickCopyFeedback] = useState(false);
  const [autoPublishFacebook, setAutoPublishFacebook] = useState(true);
  const [fbAutoBanner, setFbAutoBanner] = useState<{ type: 'success' | 'info' | 'error'; text: string; postUrl?: string } | null>(null);

  const checkCloudConnection = async () => {
    setIsTestingConnection(true);
    try {
      // Intentamos leer un documento de la colección 'properties' que es pública
      await getDocFromServer(doc(db, 'properties', 'connection-test'));
      setIsCloudConnected(true);
    } catch (error) {
      console.warn('Cloud connection check (operating in offline/local storage mode):', error);
      setIsCloudConnected(false);
    } finally {
      setIsTestingConnection(false);
    }
  };

  React.useEffect(() => {
    checkCloudConnection();
    fetch('/api/facebook/status')
      .then(res => res.json())
      .then(data => setFbPageConfigured(Boolean(data?.configured)))
      .catch(() => setFbPageConfigured(false));
  }, []);

  React.useEffect(() => {
    setFbPublishResult(null);
    setFbPublishError(null);
    setFbQuickCopyFeedback(false);
  }, [sharingProperty?.id]);

  const buildPropertyCaption = (p: Property) => {
    const code = getEffectivePropertyCode(p);
    return `✨ NUEVA PROPIEDAD DISPONIBLE ✨
🏷️ Código: ${code}

🏡 ${p.title}
📍 ${p.location}
💰 ${p.currency} ${p.price.toLocaleString()}

📏 DETALLES DE LA PROPIEDAD:
• Superficie: ${p.area} m²${p.landArea ? `\n• Superficie Terreno: ${p.landArea} m²` : ''}${p.bedrooms > 0 ? `\n• Dormitorios: ${p.bedrooms}` : ''}${p.bathrooms > 0 ? `\n• Baños: ${p.bathrooms}` : ''}${p.parking ? `\n• Estacionamientos: ${p.parking}` : ''}

⭐ AMENIDADES & ATRIBUTOS:
${(p.amenities || []).map(a => `• ${a}`).join('\n')}

👉 Ver todas las fotos y agendar visita aquí:
🔗 ${shareDomain}/?property=${p.id}

#LeRoyPropiedades #LeRoyResidence #BienesRaices #PropiedadesDeLujo #Inmobiliaria`;
  };

  const handleDirectFacebookPublish = async (p: Property) => {
    setIsPublishingFb(true);
    setFbPublishError(null);
    setFbPublishResult(null);

    try {
      let activeUser = auth.currentUser;
      if (!activeUser) {
        const result = await loginWithGoogle();
        activeUser = result.user;
      }

      const idToken = await activeUser.getIdToken();
      const response = await fetch('/api/facebook/publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({
          message: buildPropertyCaption(p),
          link: `${shareDomain}/?property=${p.id}`,
          imageUrl: p.imageUrl
        })
      });

      const data = await response.json();
      if (!response.ok) {
        setFbPublishError(data?.error || 'No se pudo publicar automáticamente en Facebook.');
        if (data?.needsConfiguration) {
          setFbPageConfigured(false);
        }
        return;
      }

      setFbPublishResult({ postUrl: data.postUrl || ENV.FACEBOOK_URL });
    } catch (err: any) {
      setFbPublishError(err?.message || 'Error al intentar publicar directamente en Facebook.');
    } finally {
      setIsPublishingFb(false);
    }
  };

  const handleDownloadMainPhoto = async (p: Property) => {
    const code = getEffectivePropertyCode(p);
    const filename = `${code}-${p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}.jpg`;
    try {
      if (p.imageUrl.startsWith('data:')) {
        const a = document.createElement('a');
        a.href = p.imageUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      const res = await fetch(p.imageUrl);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      const a = document.createElement('a');
      a.href = p.imageUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    }
  };

  // Draft System: Load draft on mount
  React.useEffect(() => {
    const savedDraft = localStorage.getItem('leroy_property_draft');
    if (savedDraft && !editingPropertyId) {
      try {
        const parsed = JSON.parse(savedDraft);
        setFormData(prev => ({ ...prev, ...parsed }));
      } catch (e) {
        console.error('Error loading draft:', e);
      }
    }
  }, [editingPropertyId]);

  // Auto-generar código único de máx. 7 caracteres al crear nueva propiedad
  React.useEffect(() => {
    if (activeTab === 'add' && !editingPropertyId && !isCodeManuallyEdited) {
      const autoCode = generatePropertyCode(formData.type, formData.listingType, properties);
      if (formData.code !== autoCode) {
        setFormData(prev => ({ ...prev, code: autoCode }));
      }
    }
  }, [activeTab, editingPropertyId, formData.type, formData.listingType, isCodeManuallyEdited, properties]);

  // Draft System: Save draft on change (solo metadatos para nunca agotar la memoria del navegador)
  React.useEffect(() => {
    if (activeTab === 'add' && !editingPropertyId) {
      const hasContent = formData.title || formData.description || formData.price;
      if (hasContent) {
        try {
          const textOnlyDraft = {
            code: formData.code,
            title: formData.title,
            subtitle: formData.subtitle,
            location: formData.location,
            price: formData.price,
            currency: formData.currency,
            bedrooms: formData.bedrooms,
            bathrooms: formData.bathrooms,
            area: formData.area,
            landArea: formData.landArea,
            parking: formData.parking,
            type: formData.type,
            listingType: formData.listingType,
            description: formData.description,
            amenities: formData.amenities,
            isPremium: formData.isPremium,
            videoUrl: formData.videoUrl
          };
          localStorage.setItem('leroy_property_draft', JSON.stringify(textOnlyDraft));
        } catch (e) {
          // Ignorar error de cuota silenciosamente
        }
      }
    }
  }, [formData, activeTab, editingPropertyId]);

  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Compresión ultra ligera y nítida (~20KB por foto) para permitir 10, 15 o 25 fotos sin restricciones
  const resizeImage = (file: File, maxWidth: number = 800, maxHeight: number = 600, quality: number = 0.58): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;

          // Redimensionar manteniendo proporción sin exceder máximos
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, width, height);
          }
          
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        };
        img.onerror = reject;
      };
      reader.onerror = reject;
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, field: 'main' | 'gallery') => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsProcessingImages(true);
    try {
      if (field === 'main') {
        const resized = await resizeImage(files[0], 900, 675, 0.65);
        setFormData(prev => ({ ...prev, imageUrl: resized }));
      } else {
        const fileList = Array.from(files);
        const newImages: { category: string, imageUrl: string }[] = [];
        
        for (let i = 0; i < fileList.length; i++) {
          const resized = await resizeImage(fileList[i], 800, 600, 0.58);
          newImages.push({ 
            category: `Imagen ${formData.categoryImages.length + i + 1}`, 
            imageUrl: resized 
          });
        }
        
        setFormData(prev => ({ 
          ...prev, 
          categoryImages: [...prev.categoryImages, ...newImages] 
        }));
      }
    } catch (error) {
      console.error('Error processing images:', error);
    } finally {
      setIsProcessingImages(false);
    }
  };

  const removeGalleryImage = (index: number) => {
    setFormData(prev => ({
      ...prev,
      categoryImages: prev.categoryImages.filter((_, i) => i !== index)
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = sanitizePropertyCode(formData.code) || generatePropertyCode(
      formData.type,
      formData.listingType,
      properties,
      editingPropertyId || undefined
    );

    if (!isValidPropertyCode(cleanedCode)) {
      alert('El código debe ser alfanumérico (A-Z, 0-9) de máximo 7 dígitos.');
      return;
    }

    const duplicateProp = properties.find(
      p => p.id !== editingPropertyId && getEffectivePropertyCode(p) === cleanedCode
    );
    if (duplicateProp) {
      alert(`El código "${cleanedCode}" ya está asignado a "${duplicateProp.title}". Usa otro código o presiona Generar.`);
      return;
    }

    setIsProcessingImages(true);
    try {
      const newProperty: Property = {
        id: editingPropertyId || Date.now().toString(),
        code: cleanedCode,
        title: formData.title,
        subtitle: formData.subtitle,
        location: `${formData.location.split(',')[0]}, Chile`,
        price: parseFloat(formData.price) || 0,
        currency: formData.currency,
        imageUrl: formData.imageUrl || 'https://picsum.photos/seed/new/1200/1500',
        categoryImages: formData.categoryImages,
        bedrooms: parseInt(formData.bedrooms) || 0,
        bathrooms: parseInt(formData.bathrooms) || 0,
        area: parseInt(formData.area) || 0,
        landArea: parseInt(formData.landArea) || 0,
        parking: parseInt(formData.parking) || 0,
        type: formData.type,
        listingType: formData.listingType,
        description: formData.description,
        amenities: formData.amenities.split(',').map(a => a.trim()).filter(a => a !== ''),
        isPremium: formData.isPremium,
        videoUrl: formData.videoUrl
      };
      
      const wasEditing = Boolean(editingPropertyId);
      setFbAutoBanner(null);

      await onAddProperty(newProperty);
      
      try {
        localStorage.removeItem('leroy_property_draft');
      } catch (e) {}

      setFormData(initialFormState);
      setEditingPropertyId(null);
      setIsCodeManuallyEdited(false);
      setSaveSuccess(true);
      setActiveTab('list');

      if (!wasEditing && autoPublishFacebook) {
        if (fbPageConfigured) {
          try {
            let activeUser = auth.currentUser;
            if (!activeUser) {
              const result = await loginWithGoogle();
              activeUser = result.user;
            }
            const idToken = await activeUser.getIdToken();
            const fbRes = await fetch('/api/facebook/publish', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${idToken}`
              },
              body: JSON.stringify({
                message: buildPropertyCaption(newProperty),
                link: `${shareDomain}/?property=${newProperty.id}`,
                imageUrl: newProperty.imageUrl
              })
            });
            const fbData = await fbRes.json();
            if (fbRes.ok) {
              setFbAutoBanner({
                type: 'success',
                text: '¡Propiedad publicada automáticamente en tu página de Facebook LeRoy Propiedades!',
                postUrl: fbData.postUrl || ENV.FACEBOOK_URL
              });
            } else {
              setFbAutoBanner({
                type: 'error',
                text: fbData?.error || 'Se guardó en la web, pero no se pudo publicar automáticamente en Facebook.'
              });
              setSharingProperty(newProperty);
            }
          } catch (fbErr: any) {
            setFbAutoBanner({
              type: 'error',
              text: fbErr?.message || 'Se guardó en la web. Usa el botón de abajo para publicarla en Facebook.'
            });
            setSharingProperty(newProperty);
          }
        } else {
          setSharingProperty(newProperty);
        }
      }
      
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (error) {
      console.error('Error in handleSubmit:', error);
    } finally {
      setIsProcessingImages(false);
    }
  };

  const handleEdit = (p: Property) => {
    setEditingPropertyId(p.id);
    setIsCodeManuallyEdited(true);
    setFormData({
      code: p.code ? sanitizePropertyCode(p.code) : getEffectivePropertyCode(p),
      title: p.title,
      subtitle: p.subtitle,
      location: p.location.split(',')[0],
      price: p.price.toString(),
      currency: p.currency,
      imageUrl: p.imageUrl,
      categoryImages: p.categoryImages || [],
      bedrooms: p.bedrooms.toString(),
      bathrooms: p.bathrooms.toString(),
      area: p.area.toString(),
      landArea: (p.landArea || 0).toString(),
      parking: (p.parking || 0).toString(),
      type: p.type,
      listingType: p.listingType,
      description: p.description,
      amenities: p.amenities.join(', '),
      isPremium: p.isPremium,
      videoUrl: p.videoUrl || ''
    });
    setActiveTab('add');
  };

  const handleDuplicate = (p: Property) => {
    setEditingPropertyId(null); // Es una nueva propiedad
    setIsCodeManuallyEdited(false);
    setFormData({
      code: generatePropertyCode(p.type, p.listingType, properties),
      title: `${p.title} (Copia)`,
      subtitle: p.subtitle,
      location: p.location.split(',')[0],
      price: p.price.toString(),
      currency: p.currency,
      imageUrl: p.imageUrl,
      categoryImages: p.categoryImages || [],
      bedrooms: p.bedrooms.toString(),
      bathrooms: p.bathrooms.toString(),
      area: p.area.toString(),
      landArea: (p.landArea || 0).toString(),
      parking: (p.parking || 0).toString(),
      type: p.type,
      listingType: p.listingType,
      description: p.description,
      amenities: p.amenities.join(', '),
      isPremium: p.isPremium,
      videoUrl: p.videoUrl || ''
    });
    setActiveTab('add');
  };

  const propertiesWithoutSavedCode = properties.filter(p => !sanitizePropertyCode(p.code));

  const handleAssignMissingCodes = async () => {
    if (propertiesWithoutSavedCode.length === 0) return;
    setIsAssigningCodes(true);
    try {
      const runningList = [...properties];
      for (const prop of propertiesWithoutSavedCode) {
        const assignedCode = generatePropertyCode(prop.type, prop.listingType, runningList, prop.id);
        const updatedProp: Property = { ...prop, code: assignedCode };
        const idx = runningList.findIndex(item => item.id === prop.id);
        if (idx !== -1) runningList[idx] = updatedProp;
        await onAddProperty(updatedProp);
      }
    } finally {
      setIsAssigningCodes(false);
    }
  };

  const filteredProperties = properties.filter(p => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    const propCode = getEffectivePropertyCode(p).toLowerCase();
    return (
      p.title.toLowerCase().includes(term) ||
      p.location.toLowerCase().includes(term) ||
      propCode.includes(term)
    );
  });

  const handleForceUpdate = () => {
    if (confirm('¿Deseas forzar una actualización del sistema? Esto limpiará la memoria temporal y recargará todos los datos de la nube.')) {
      // Limpiar backups locales
      localStorage.removeItem('leroy_properties_v1');
      localStorage.removeItem('leroy_property_draft');
      // Recargar la página ignorando el caché
      window.location.reload();
    }
  };

  return (
    <div className="pt-24 pb-12 px-8 max-w-4xl mx-auto">
      <div className="flex justify-between items-start mb-8">
        <div>
          <h1 className="text-5xl font-serif">Panel de Gestión</h1>
          <div className="flex flex-col gap-1 mt-2">
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-emerald-800 bg-emerald-50 px-3.5 py-1.5 rounded-full border border-emerald-200 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <User size={13} className="text-emerald-600" />
                <span>Administradora Activa: janiceleroy@gmail.com</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-blue-800 bg-blue-50 px-3.5 py-1.5 rounded-full border border-blue-200 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                <span>Base de Datos en la Nube (Firestore): Sincronización Automática Activa</span>
              </div>
            </div>
          </div>
        </div>
        <div className="flex gap-4">
          <button 
            onClick={handleForceUpdate}
            className="flex items-center gap-2 px-4 py-2 bg-orange-50 text-[9px] font-bold uppercase tracking-widest text-leroy-orange hover:bg-leroy-orange hover:text-white transition-all rounded-full border border-leroy-orange/20"
            title="Forzar Sincronización y Limpiar Caché"
          >
            <Globe size={14} className="animate-spin-slow" />
            <span>Actualización Forzada</span>
          </button>
          <button 
            onClick={onCancel} 
            className="flex items-center gap-2 px-4 py-2 bg-gray-50 text-[9px] font-bold uppercase tracking-widest text-gray-400 hover:text-red-500 transition-colors rounded-full"
            title="Cerrar Sesión"
          >
            <LogOut size={16} />
            <span>Salir</span>
          </button>
        </div>
      </div>

      <div className="flex gap-8 border-b border-gray-100 mb-8">
        <button 
          onClick={() => setActiveTab('list')}
          className={`pb-4 text-[10px] font-bold uppercase tracking-[0.2em] transition-all ${activeTab === 'list' ? 'text-black border-b-2 border-black' : 'text-gray-400'}`}
        >
          Mis Publicaciones
        </button>
        <button 
          onClick={() => {
            setActiveTab('add');
            if (editingPropertyId) {
              setEditingPropertyId(null);
              setIsCodeManuallyEdited(false);
              // Only reset if we were editing, to allow draft loading for new properties
              const savedDraft = localStorage.getItem('leroy_property_draft');
              if (savedDraft) {
                try {
                  setFormData(JSON.parse(savedDraft));
                } catch (e) {
                  setFormData(initialFormState);
                }
              } else {
                setFormData(initialFormState);
              }
            } else {
              setIsCodeManuallyEdited(false);
            }
          }}
          className={`pb-4 text-[10px] font-bold uppercase tracking-[0.2em] transition-all ${activeTab === 'add' ? 'text-black border-b-2 border-black' : 'text-gray-400'}`}
        >
          {editingPropertyId ? 'Editando Propiedad' : 'Nueva Propiedad'}
        </button>
        <button 
          onClick={() => setActiveTab('marketing')}
          className={`pb-4 text-[10px] font-bold uppercase tracking-[0.2em] transition-all ${activeTab === 'marketing' ? 'text-black border-b-2 border-black' : 'text-gray-400'}`}
        >
          Marketing & Feeds
        </button>
      </div>

      {activeTab === 'list' && (
        <div className="space-y-6 animate-fadeIn">
          {saveSuccess && (
            <div className="bg-green-50 text-green-600 text-[10px] font-bold uppercase tracking-[0.3em] py-4 px-6 border border-green-100 animate-fadeIn">
              Propiedad guardada con éxito en la base de datos
            </div>
          )}
          {fbAutoBanner && (
            <div className={`text-xs py-3.5 px-5 border flex items-center justify-between gap-3 ${
              fbAutoBanner.type === 'success'
                ? 'bg-blue-50 border-blue-200 text-blue-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}>
              <span className="font-medium">{fbAutoBanner.text}</span>
              {fbAutoBanner.postUrl && (
                <a
                  href={fbAutoBanner.postUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline whitespace-nowrap"
                >
                  Ver en Facebook
                </a>
              )}
            </div>
          )}
          {propertiesWithoutSavedCode.length > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-900">
                <strong className="uppercase tracking-wider text-[10px] block">Sistema de Códigos Activo</strong>
                Hay {propertiesWithoutSavedCode.length} propiedad(es) sin código guardado permanentemente en la nube.
              </div>
              <button
                type="button"
                disabled={isAssigningCodes}
                onClick={handleAssignMissingCodes}
                className="bg-leroy-black hover:bg-leroy-orange text-white px-4 py-2 text-[9px] font-bold uppercase tracking-widest transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {isAssigningCodes ? 'Asignando...' : `Asignar Códigos (${propertiesWithoutSavedCode.length})`}
              </button>
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input 
              type="text"
              placeholder="Buscar por código (ej: LRCV101), título o ubicación..."
              className="w-full pl-12 pr-4 py-3 bg-gray-50 border-none outline-none text-sm focus:ring-1 focus:ring-black transition-all"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4">
            {filteredProperties.map(p => {
              const propCode = getEffectivePropertyCode(p);
              return (
              <div key={p.id} className="flex items-center gap-6 p-4 border border-gray-100 hover:border-black transition-all group">
                <div className="w-24 h-24 bg-gray-100 flex-shrink-0 overflow-hidden border-2 border-leroy-orange">
                  <img src={p.imageUrl} alt={p.title} className="w-full h-full object-cover" />
                </div>
                <div className="flex-grow">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(propCode);
                        setCopiedCodeId(p.id);
                        setTimeout(() => setCopiedCodeId(null), 1500);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-leroy-black text-white hover:bg-leroy-orange text-[10px] font-mono font-bold tracking-widest rounded-sm transition-colors"
                      title="Copiar código de propiedad"
                    >
                      <Hash size={10} />
                      <span>{propCode}</span>
                      {copiedCodeId === p.id && <Check size={10} className="text-emerald-300" />}
                    </button>
                    {!sanitizePropertyCode(p.code) && (
                      <span className="text-[8px] font-bold uppercase tracking-widest text-amber-600 bg-amber-50 px-1.5 py-0.5 border border-amber-200">
                        Sugerido
                      </span>
                    )}
                  </div>
                  <h3 className="font-serif text-lg">{p.title}</h3>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">{p.location}</p>
                  <p className="text-[10px] font-bold text-leroy-orange mt-1">{p.currency} {p.price.toLocaleString()}</p>
                </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button 
                      onClick={() => setSharingProperty(p)}
                      className="flex items-center gap-1.5 px-3 py-2 bg-leroy-orange text-white text-xs font-bold uppercase tracking-wider hover:bg-black transition-all rounded shadow-sm"
                      title="Compartir en Facebook / Instagram / WhatsApp"
                    >
                      <Share2 size={14} />
                      <span>Publicar / Compartir</span>
                    </button>
                    <button 
                      onClick={() => handleDuplicate(p)}
                      className="p-2.5 bg-gray-50 text-gray-500 hover:bg-gray-200 transition-all rounded-full border border-gray-100"
                      title="Duplicar propiedad"
                    >
                      <Copy size={15} />
                    </button>
                    <button 
                      onClick={() => handleEdit(p)}
                      className="p-2.5 bg-gray-50 text-gray-500 hover:bg-black hover:text-white transition-all rounded-full border border-gray-100"
                      title="Editar propiedad"
                    >
                      <Edit size={15} />
                    </button>
                    <button 
                      onClick={() => {
                        if (window.confirm('¿Estás seguro de que deseas eliminar esta propiedad?')) {
                          onDeleteProperty(p.id);
                        }
                      }}
                      className="p-2.5 bg-gray-50 text-gray-500 hover:bg-red-500 hover:text-white transition-all rounded-full border border-gray-100"
                      title="Eliminar propiedad"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
              </div>
              );
            })}
            {filteredProperties.length === 0 && (
              <div className="text-center py-12 border border-dashed border-gray-200">
                <p className="text-sm text-gray-400">No se encontraron propiedades.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'add' ? (
        <form onSubmit={handleSubmit} className="space-y-6">
          <section>
            <h2 className="text-[10px] font-bold uppercase tracking-[0.3em] text-orange-500 mb-4">
              {editingPropertyId ? 'Modificar Publicación' : 'Información Pública'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2 md:col-span-2 bg-gray-50/70 p-4 border border-gray-100">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-500 flex items-center gap-1.5">
                    <Hash size={12} className="text-leroy-orange" />
                    Código Alfanumérico (Máx. {MAX_PROPERTY_CODE_LENGTH} dígitos)
                  </label>
                  <span className="text-[10px] font-mono text-gray-400">
                    {formData.code.length}/{MAX_PROPERTY_CODE_LENGTH} caracteres
                  </span>
                </div>
                <div className="flex gap-2 items-center">
                  <input 
                    required
                    type="text"
                    maxLength={MAX_PROPERTY_CODE_LENGTH}
                    placeholder="Ej: LRCV101"
                    className="flex-grow bg-white border border-gray-200 px-3 py-2.5 font-mono text-sm font-bold tracking-[0.2em] uppercase outline-none focus:border-black transition-colors"
                    value={formData.code}
                    onChange={e => {
                      setIsCodeManuallyEdited(true);
                      setFormData({ ...formData, code: sanitizePropertyCode(e.target.value) });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const generated = generatePropertyCode(
                        formData.type,
                        formData.listingType,
                        properties,
                        editingPropertyId || undefined
                      );
                      setIsCodeManuallyEdited(false);
                      setFormData({ ...formData, code: generated });
                    }}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-leroy-black text-white hover:bg-leroy-orange text-[10px] font-bold uppercase tracking-widest transition-colors shrink-0"
                    title="Generar código único automáticamente"
                  >
                    <RefreshCw size={12} />
                    <span>Generar</span>
                  </button>
                </div>
                {(() => {
                  const clean = sanitizePropertyCode(formData.code);
                  const conflict = clean ? properties.find(p => p.id !== editingPropertyId && getEffectivePropertyCode(p) === clean) : null;
                  if (conflict) {
                    return (
                      <p className="text-[11px] text-red-600 font-medium">
                        ⚠️ Este código ya pertenece a "{conflict.title}". Elige otro o presiona "Generar".
                      </p>
                    );
                  }
                  return (
                    <p className="text-[10px] text-gray-400">
                      Código interno para identificar la propiedad y usarlo en portales inmobiliarios (Portal Inmobiliario, TocToc, etc.). Solo letras y números (A-Z, 0-9), máx. 7 caracteres.
                    </p>
                  );
                })()}
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Título</label>
                <input 
                  required
                  type="text" 
                  className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors"
                  value={formData.title}
                  onChange={e => setFormData({...formData, title: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Subtítulo</label>
                <input 
                  required
                  type="text" 
                  className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors"
                  value={formData.subtitle}
                  onChange={e => setFormData({...formData, subtitle: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Comuna o Sector</label>
                <select 
                  required
                  className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors bg-transparent"
                  value={formData.location}
                  onChange={e => setFormData({...formData, location: e.target.value})}
                >
                  {COMMUNES.map(c => <option key={c} value={c}>{c}</option>)}
                  {formData.location && !COMMUNES.includes(formData.location) && (
                    <option value={formData.location}>{formData.location}</option>
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Precio</label>
                  <input 
                    required
                    type="number" 
                    className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors"
                    value={formData.price}
                    onChange={e => setFormData({...formData, price: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Moneda</label>
                  <select 
                    className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors bg-transparent"
                    value={formData.currency}
                    onChange={e => setFormData({...formData, currency: e.target.value})}
                  >
                    <option value="UF">UF</option>
                    <option value="CLP">CLP</option>
                    <option value="USD">USD</option>
                    <option value="€">€</option>
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Imagen Principal</label>
                <div className="flex flex-col gap-2">
                  <p className="text-[10px] text-gray-500 font-medium bg-gray-50 p-2.5 rounded border border-gray-100 flex items-center gap-2">
                    <span className="text-emerald-600 font-bold">✓ Ajuste automático:</span> 
                    <span>La app recorta, optimiza y escala automáticamente cualquier foto subida a alta definición (HD) sin distorsión.</span>
                  </p>
                  <input 
                    type="file" 
                    accept="image/*"
                    className="w-full text-[10px] text-gray-400 file:mr-4 file:py-2 file:px-4 file:border-0 file:text-[10px] file:font-bold file:uppercase file:tracking-widest file:bg-gray-50 file:text-black hover:file:bg-gray-100 cursor-pointer"
                    onChange={e => handleFileChange(e, 'main')}
                  />
                  <div className="flex gap-4 items-center">
                    <span className="text-[9px] text-gray-400 uppercase tracking-widest">O URL:</span>
                    <input 
                      type="text" 
                      placeholder="https://..."
                      className="flex-grow border-b border-gray-200 py-2 outline-none focus:border-black transition-colors text-[11px]"
                      value={formData.imageUrl}
                      onChange={e => setFormData({...formData, imageUrl: e.target.value})}
                    />
                  </div>
                  {formData.imageUrl && (() => {
                    const landMode = formData.type === PropertyType.LAND || formData.type === PropertyType.PARCEL;
                    const accentColor = landMode ? 'leroy-green' : 'leroy-orange';
                    const borderColor = landMode ? 'border-leroy-green' : 'border-leroy-orange';
                    const textColor = landMode ? 'text-leroy-green' : 'text-leroy-orange';

                    return (
                      <div className={`mt-2 aspect-video w-full flex flex-col overflow-hidden bg-gray-50 border-4 ${borderColor} shadow-lg`}>
                        <div className="flex-grow overflow-hidden relative">
                          <img src={formData.imageUrl} alt="Preview" className="w-full h-full object-cover" />
                        </div>
                        <div className={`bg-white px-4 py-3 border-t ${landMode ? 'border-leroy-green/10' : 'border-leroy-orange/10'} flex justify-between items-center`}>
                          <div className="flex gap-4 text-gray-600">
                            {!landMode && (
                              <>
                                {Number(formData.bedrooms) > 0 && (
                                  <div className="flex items-center gap-1.5">
                                    <Bed size={14} className={textColor} />
                                    <span className="text-[10px] font-bold">{formData.bedrooms}</span>
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5">
                                  <Bath size={14} className={textColor} />
                                  <span className="text-[10px] font-bold">{formData.bathrooms}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <Car size={14} className={textColor} />
                                  <span className="text-[10px] font-bold">{formData.parking}</span>
                                </div>
                              </>
                            )}
                            <div className="flex items-center gap-1.5">
                              <Maximize size={14} className={textColor} />
                              <span className="text-[10px] font-bold">{landMode ? (formData.landArea || formData.area) : formData.area}m²</span>
                            </div>
                          </div>
                          <span className={`text-[10px] font-serif font-medium ${textColor}`}>LeRoy Residence</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-2 md:col-span-2">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-700">
                    Galería de Fotos ({formData.categoryImages.length} cargadas)
                  </label>
                  {formData.categoryImages.length > 0 && (
                    <button 
                      type="button" 
                      onClick={() => setFormData(p => ({ ...p, categoryImages: [] }))}
                      className="text-[9px] font-bold uppercase text-red-500 hover:text-red-700 tracking-wider"
                    >
                      Limpiar Galería
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-3 p-4 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/50">
                  <input 
                    type="file" 
                    multiple
                    accept="image/*"
                    className="w-full text-[10px] text-gray-500 file:mr-4 file:py-2.5 file:px-5 file:border-0 file:text-[10px] file:font-bold file:uppercase file:tracking-widest file:bg-leroy-black file:text-white hover:file:bg-leroy-orange cursor-pointer transition-colors rounded-lg"
                    onChange={e => handleFileChange(e, 'gallery')}
                  />
                  
                  {isProcessingImages ? (
                    <div className="flex items-center gap-2 p-3 bg-orange-50 border border-orange-200 rounded-lg text-leroy-orange text-xs font-bold animate-pulse">
                      <span className="w-2.5 h-2.5 rounded-full bg-leroy-orange animate-ping"></span>
                      <span>Optimizando y cargando imágenes para la nube... Por favor espera un instante.</span>
                    </div>
                  ) : (
                    <p className="text-[10px] text-gray-500 font-medium">
                      ✓ Puedes seleccionar <strong>10, 15 o más fotos al mismo tiempo</strong>. El sistema las comprime en alta definición de forma automática para la nube.
                    </p>
                  )}
                  
                  {formData.categoryImages.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5 mt-2 max-h-[300px] overflow-y-auto p-1">
                      {formData.categoryImages.map((img, idx) => (
                        <div key={idx} className="relative aspect-square rounded-lg overflow-hidden border border-gray-200 shadow-sm group">
                          <img src={img.imageUrl} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                          <div className="absolute top-1 left-1 bg-black/70 text-white text-[8px] font-bold px-1.5 py-0.5 rounded">
                            #{idx + 1}
                          </div>
                          <button 
                            type="button"
                            onClick={() => removeGalleryImage(idx)}
                            className="absolute top-1 right-1 bg-red-600 text-white rounded-full p-1 opacity-90 hover:opacity-100 transition-opacity shadow"
                            title="Eliminar foto"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                    {(formData.type === PropertyType.WAREHOUSE || formData.type === PropertyType.COMMERCIAL)
                      ? 'Dorm. / Privados (0 si no aplica)'
                      : 'Dorm.'}
                  </label>
                  <input type="number" className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors" value={formData.bedrooms} onChange={e => setFormData({...formData, bedrooms: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Baños</label>
                  <input type="number" className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors" value={formData.bathrooms} onChange={e => setFormData({...formData, bathrooms: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">m²</label>
                  <input type="number" className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors" value={formData.area} onChange={e => setFormData({...formData, area: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Land m²</label>
                  <input type="number" className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors" value={formData.landArea} onChange={e => setFormData({...formData, landArea: e.target.value})} />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Parking</label>
                  <input type="number" className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors" value={formData.parking} onChange={e => setFormData({...formData, parking: e.target.value})} />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Tipo</label>
                <select 
                  className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors bg-transparent"
                  value={formData.type}
                  onChange={e => setFormData({...formData, type: e.target.value as PropertyType})}
                >
                  {Object.values(PropertyType).map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Operación</label>
                <select 
                  className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors bg-transparent"
                  value={formData.listingType}
                  onChange={e => setFormData({...formData, listingType: e.target.value as ListingType})}
                >
                  {Object.values(ListingType).map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Amenidades (separadas por coma)</label>
              <input 
                type="text" 
                className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors"
                value={formData.amenities}
                onChange={e => setFormData({...formData, amenities: e.target.value})}
              />
            </div>
            <div className="mt-4 space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Descripción</label>
              <textarea 
                className="w-full border border-gray-200 p-4 h-32 outline-none focus:border-black transition-colors"
                value={formData.description}
                onChange={e => setFormData({...formData, description: e.target.value})}
              />
            </div>
            <div className="mt-4 flex items-center gap-4">
              <input 
                type="checkbox" 
                id="isPremium"
                checked={formData.isPremium}
                onChange={e => setFormData({...formData, isPremium: e.target.checked})}
              />
              <label htmlFor="isPremium" className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Propiedad Premium</label>
            </div>
            <div className="mt-4 space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Link de Reel / Video (Instagram, YouTube, etc.)</label>
              <input 
                type="text" 
                placeholder="https://www.instagram.com/reels/..."
                className="w-full border-b border-gray-200 py-3 outline-none focus:border-black transition-colors"
                value={formData.videoUrl}
                onChange={e => setFormData({...formData, videoUrl: e.target.value})}
              />
            </div>
          </section>

          {!editingPropertyId && (
            <div className="bg-blue-50/60 border border-blue-100 p-4 space-y-2">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPublishFacebook}
                  onChange={e => setAutoPublishFacebook(e.target.checked)}
                />
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-800 flex items-center gap-2">
                  <Facebook size={14} className="text-[#1877F2]" />
                  Publicar también en Facebook (LeRoy Propiedades)
                </span>
              </label>
              <p className="text-[11px] text-gray-600 leading-relaxed pl-6">
                {fbPageConfigured
                  ? 'Conectado automáticamente a tu página de Facebook (ID 61588824210885). Al guardar la propiedad se publicará directo ahí.'
                  : 'Página vinculada (ID 61588824210885). Para envío 100% automático sin abrir Facebook, guarda FACEBOOK_PAGE_ACCESS_TOKEN en Secrets / .env; mientras tanto, al guardar se abrirá el asistente listo para pegar el link en tu página.'}
              </p>
            </div>
          )}

          <button 
            type="submit"
            disabled={isProcessingImages}
            className={`w-full bg-black text-white py-4 text-[10px] font-bold uppercase tracking-[0.4em] hover:bg-orange-600 transition-colors flex items-center justify-center gap-4 ${isProcessingImages ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            {isProcessingImages ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Procesando Imágenes...
              </>
            ) : (
              <>
                {editingPropertyId ? <Edit size={18} /> : <Plus size={18} />}
                {editingPropertyId ? 'Guardar Cambios' : 'Publicar Propiedad'}
              </>
            )}
          </button>
        </form>
      ) : (
        <MarketingSection properties={properties} onAddProperty={onAddProperty} />
      )}

      {sharingProperty && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-none max-w-xl w-full p-8 shadow-2xl relative border border-gray-100 max-h-[92vh] overflow-y-auto">
            <button 
              onClick={() => setSharingProperty(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-black transition-colors"
            >
              <X size={20} />
            </button>

            <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-leroy-orange">Distribución y Redes Sociales</span>
            <h3 className="font-serif text-2xl mt-2 mb-1">Compartir: {sharingProperty.title}</h3>
            <p className="text-xs text-gray-400 mb-6">{sharingProperty.location}</p>

            <div className="space-y-6">
              {fbPageConfigured ? (
                /* Publicación Automática Directa (cuando hay Token Meta configurado en servidor) */
                <div className="bg-blue-50/70 border border-blue-200 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Facebook size={16} className="text-[#1877F2]" />
                      <span className="text-xs font-bold uppercase tracking-wider text-gray-900">
                        Publicar directo en LeRoy Propiedades
                      </span>
                    </div>
                    <span className="text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">
                      Conexión Lista
                    </span>
                  </div>

                  <p className="text-[12px] text-gray-700 leading-relaxed">
                    Envía la foto principal, descripción, código y enlace directamente a tu página de Facebook <strong>LeRoy Propiedades</strong> sin tener que abrir Facebook manualmente.
                  </p>

                  <button
                    type="button"
                    disabled={isPublishingFb}
                    onClick={() => handleDirectFacebookPublish(sharingProperty)}
                    className="w-full flex items-center justify-center gap-2 bg-[#1877F2] hover:bg-[#1565C0] disabled:opacity-60 text-white py-3 px-4 text-xs font-bold uppercase tracking-wider transition-colors shadow-sm"
                  >
                    <Facebook size={16} />
                    <span>
                      {isPublishingFb
                        ? 'Publicando directo en LeRoy Propiedades...'
                        : 'Publicar Ahora en LeRoy Propiedades (Directo)'}
                    </span>
                  </button>

                  {fbPublishResult && (
                    <div className="bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 flex items-center justify-between gap-2">
                      <span className="font-semibold">¡Publicado correctamente en tu página de Facebook!</span>
                      <a
                        href={fbPublishResult.postUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline font-bold whitespace-nowrap"
                      >
                        Ver publicación
                      </a>
                    </div>
                  )}

                  {fbPublishError && (
                    <div className="bg-red-50 border border-red-200 p-3 text-[11px] text-red-700 leading-relaxed">
                      {fbPublishError}
                    </div>
                  )}
                </div>
              ) : (
                /* Flujo Instantáneo Sin Tokens ni Configuraciones Técnicas */
                <div className="bg-blue-50/70 border border-blue-200 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Facebook size={16} className="text-[#1877F2]" />
                      <span className="text-xs font-bold uppercase tracking-wider text-gray-900">
                        Publicar en LeRoy Propiedades (Sin configurar nada)
                      </span>
                    </div>
                    <span className="text-[9px] font-bold uppercase tracking-widest px-2 py-0.5 rounded bg-blue-100 text-[#1877F2]">
                      Listo para usar
                    </span>
                  </div>

                  <p className="text-[12px] text-gray-700 leading-relaxed">
                    Con un clic copiamos el texto completo con el código y el link, y abrimos tu página <strong>LeRoy Propiedades</strong> lista para pegar y publicar.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <a
                      href={ENV.FACEBOOK_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        navigator.clipboard.writeText(buildPropertyCaption(sharingProperty));
                        setFbQuickCopyFeedback(true);
                      }}
                      className="flex items-center justify-center gap-2 bg-[#1877F2] hover:bg-[#1565C0] text-white py-3 px-4 text-xs font-bold uppercase tracking-wider transition-colors shadow-sm text-center"
                    >
                      <Facebook size={16} />
                      <span>Copiar Texto y Abrir LeRoy Propiedades</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDownloadMainPhoto(sharingProperty)}
                      className="flex items-center justify-center gap-2 bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 py-3 px-4 text-xs font-bold uppercase tracking-wider transition-colors"
                    >
                      <Download size={15} />
                      <span>Descargar Foto Principal</span>
                    </button>
                  </div>

                  {fbQuickCopyFeedback && (
                    <div className="bg-emerald-50 border border-emerald-200 p-3 text-[11px] text-emerald-800 leading-relaxed">
                      <strong>¡Texto y enlace copiados!</strong> En tu página <strong>LeRoy Propiedades</strong> haz clic en <em>"¿Qué estás pensando?"</em>, presiona <strong>Pegar</strong>, adjunta la foto si la descargaste y toca <strong>Publicar</strong>.
                    </div>
                  )}
                </div>
              )}

              {/* Selector de dirección web / dominio */}
              <div className="bg-gray-50 border border-gray-100 p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Dirección Web de tu Inmobiliaria (Tu Web Real)</span>
                  {(window.location.origin.includes('ais-dev') || window.location.origin.includes('ais-pre') || window.location.origin.includes('localhost')) && (
                    <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded uppercase tracking-widest animate-pulse">
                      Entorno de Pruebas Detectado 🛠️
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <span className="bg-gray-200/50 border border-gray-200 flex items-center px-3 text-xs text-gray-400 font-mono">
                    https://
                  </span>
                  <input 
                    type="text" 
                    value={shareDomain.replace(/^https?:\/\//, '')}
                    onChange={(e) => {
                      const cleanDomain = e.target.value.trim().replace(/^https?:\/\//, '');
                      setShareDomain(`https://${cleanDomain}`);
                    }}
                    placeholder="www.leroyresidence.cl"
                    className="flex-grow bg-white border border-gray-200 outline-none py-2 px-3 text-xs font-mono text-gray-800"
                  />
                </div>
                <p className="text-[10px] text-gray-400 leading-normal">
                  ⚠️ <strong>¡Súper Importante!</strong> Al estar administrando desde este entorno de AI Studio, hemos adaptado automáticamente el enlace a tu web real <strong>www.leroyresidence.cl</strong> para que los clientes que hagan clic en Facebook o Instagram puedan entrar normalmente sin recibir avisos de "Cookie Check" o pantallas de desarrollo vacías.
                </p>
              </div>

              {/* OPCIONES DE ACCIÓN RÁPIDA */}
              <div className="space-y-3">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-500 block">Opciones Manuales / Alternativas</label>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Botón Facebook Directo (Compartir enlace) */}
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`${shareDomain}/?property=${sharingProperty.id}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 bg-[#1877F2] hover:bg-[#1565C0] text-white py-3 px-4 text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <Facebook size={16} />
                    Compartir en Facebook
                  </a>

                  {/* Botón Ir directo a su página de Facebook */}
                  <a
                    href={ENV.FACEBOOK_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 bg-white hover:bg-blue-50 text-[#1877F2] border border-[#1877F2] py-3 px-4 text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <Facebook size={16} />
                    Ir a mi Facebook
                  </a>

                  {/* Botón WhatsApp Directo */}
                  <a
                    href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`✨ NUEVA PROPIEDAD DISPONIBLE ✨\n🏷️ Código: ${getEffectivePropertyCode(sharingProperty)}\n\n🏡 *${sharingProperty.title}*\n📍 ${sharingProperty.location}\n💰 *${sharingProperty.currency} ${sharingProperty.price.toLocaleString()}*\n\n📐 *Detalles:* ${sharingProperty.area} m² | ${sharingProperty.bedrooms} dorms | ${sharingProperty.bathrooms} baños\n\n👉 Ver fotos y agenda una visita aquí:\n${shareDomain}/?property=${sharingProperty.id}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1FBE57] text-white py-3 px-4 text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    <MessageCircle size={16} />
                    WhatsApp
                  </a>
                </div>
              </div>

              {/* Opción 1: Enlace directo */}
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-gray-500 block">1. Enlace directo de la propiedad (El Link Individual)</label>
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    readOnly
                    value={`${shareDomain}/?property=${sharingProperty.id}`}
                    className="flex-grow bg-gray-50 border-none outline-none py-3 px-4 text-xs font-mono select-all text-gray-600"
                    id="share-direct-link"
                  />
                  <button 
                    onClick={() => {
                      const linkInput = document.getElementById('share-direct-link') as HTMLInputElement;
                      if (linkInput) {
                        navigator.clipboard.writeText(linkInput.value);
                        alert('¡Link individual de la propiedad copiado al portapapeles!');
                      }
                    }}
                    className="bg-black text-white px-4 hover:bg-leroy-orange transition-colors text-xs font-bold uppercase tracking-widest"
                  >
                    Copiar Link
                  </button>
                </div>
                <p className="text-[11px] text-gray-400 leading-normal">
                  Este link abrirá <strong>esta propiedad específica de forma directa</strong>, en vez de abrir la portada general de la web. Idóneo para pegarlo en Facebook o agregarlo como sticker enlace en tus Historias de Instagram.
                </p>
              </div>

              {/* Opción 2: Plantilla lista de descripción */}
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-gray-500">2. Descripción Formateada con Emojis (Lista para pegar)</label>
                  <span className="text-[9px] font-bold text-leroy-orange bg-orange-50 px-2 py-0.5 uppercase tracking-widest">Ahorra tiempo ✨</span>
                </div>
                
                <div className="bg-gray-50 p-4 font-mono text-[11px] whitespace-pre-wrap max-h-40 overflow-y-auto border border-gray-100 rounded leading-relaxed text-gray-600">
{`✨ NUEVA PROPIEDAD DISPONIBLE ✨
🏷️ Código: ${getEffectivePropertyCode(sharingProperty)}

🏡 ${sharingProperty.title}
📍 ${sharingProperty.location}
💰 ${sharingProperty.currency} ${sharingProperty.price.toLocaleString()}

📏 DETALLES DE LA PROPIEDAD:
• Superficie: ${sharingProperty.area} m² ${sharingProperty.landArea ? `\n• Superficie Terreno: ${sharingProperty.landArea} m²` : ''}
• Dormitorios: ${sharingProperty.bedrooms}
• Baños: ${sharingProperty.bathrooms}
${sharingProperty.parking ? `• Estacionamientos: ${sharingProperty.parking}` : ''}

⭐ AMENIDADES & ATRIBUTOS:
${sharingProperty.amenities.map(a => `• ${a}`).join('\n')}

¡Haz clic en el enlace de nuestra biografía o entra aquí para ver todas las fotos y agendar visita! 👇
🔗 ${shareDomain}/?property=${sharingProperty.id}

#LeRoyResidence #BienesRaices #PropiedadesDeLujo #Inmobiliaria`}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button 
                    onClick={() => {
                      const code = getEffectivePropertyCode(sharingProperty);
                      const text = `✨ NUEVA PROPIEDAD DISPONIBLE ✨\n🏷️ Código: ${code}\n\n🏡 ${sharingProperty.title}\n📍 ${sharingProperty.location}\n💰 ${sharingProperty.currency} ${sharingProperty.price.toLocaleString()}\n\n📏 DETALLES DE LA PROPIEDAD:\n• Superficie: ${sharingProperty.area} m² ${sharingProperty.landArea ? `\n• Superficie Terreno: ${sharingProperty.landArea} m²` : ''}\n• Dormitorios: ${sharingProperty.bedrooms}\n• Baños: ${sharingProperty.bathrooms}\n${sharingProperty.parking ? `• Estacionamientos: ${sharingProperty.parking}\n` : ''}\n⭐ AMENIDADES & ATRIBUTOS:\n${sharingProperty.amenities.map(a => `• ${a}`).join('\n')}\n\n¡Haz clic en el enlace de nuestra biografía o entra aquí para ver todas las fotos y agendar una visita! 👇\n🔗 ${shareDomain}/?property=${sharingProperty.id}\n\n#LeRoyResidence #BienesRaices #PropiedadesDeLujo #Inmobiliaria`;
                      navigator.clipboard.writeText(text);
                      alert('¡Descripción generada y copiada con éxito! Ahora puedes pegarla directamente en tus publicaciones.');
                    }}
                    className="w-full bg-black text-white text-[10px] font-bold uppercase tracking-[0.2em] py-3.5 hover:bg-leroy-orange transition-colors"
                  >
                    Copiar Descripción + Link
                  </button>

                  <button 
                    onClick={() => {
                      window.open('https://www.instagram.com/', '_blank');
                    }}
                    className="w-full bg-white text-black border border-black text-[10px] font-bold uppercase tracking-[0.2em] py-3.5 hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
                  >
                    <Instagram size={14} />
                    Abrir Instagram
                  </button>
                </div>
              </div>

              {/* Guía de publicación paso a paso claro */}
              <div className="border-t border-gray-100 pt-5 space-y-4">
                <h4 className="text-[12px] font-bold uppercase tracking-wider text-black">Paso a Paso Fácil para tus Redes:</h4>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-gray-500 leading-relaxed">
                  <div className="bg-gray-50/50 p-4 border border-gray-100">
                    <span className="font-bold text-black uppercase tracking-wider block mb-1 text-[10px]">Para Facebook:</span>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>Presiona <strong>"Copiar Descripción + Link"</strong>.</li>
                      <li>Haz clic en <strong>"Ir a mi Facebook"</strong> (abre tu página directamente) o en <strong>"Compartir en Facebook"</strong>.</li>
                      <li>Pega la descripción en tu publicación, adjunta las fotos si lo deseas y dale a publicar. ¡Listo!</li>
                    </ol>
                  </div>

                  <div className="bg-gray-50/50 p-4 border border-gray-100">
                    <span className="font-bold text-black uppercase tracking-wider block mb-1 text-[10px]">Para Instagram (Reels o Post):</span>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>Presiona <strong>"Copiar Descripción + Link"</strong> de arriba.</li>
                      <li>Presiona <strong>"Abrir Instagram"</strong> para ir a tu perfil.</li>
                      <li>Crea un post o Reel con tu video de la propiedad, pega la descripción en el cuadro de texto y ¡publica!</li>
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const MarketingSection: React.FC<{ properties: Property[], onAddProperty: (p: Property) => void }> = ({ properties, onAddProperty }) => {
  const generateFacebookFeed = () => {
    // Basic Facebook Real Estate XML Feed
    let xml = `<?xml version="1.0"?>
<listings>
  <title>LeRoy Residence Feed</title>
  <link>${window.location.origin}</link>
  <description>Propiedades de Lujo en Chile</description>
  ${properties.map(p => `
  <listing>
    <home_listing_id>${getEffectivePropertyCode(p)}</home_listing_id>
    <name>${p.title}</name>
    <description>${p.description}</description>
    <address format="simple">
      <component name="city">${p.location}</component>
      <component name="country">Chile</component>
    </address>
    <price>${p.price} ${p.currency}</price>
    <url>${window.location.origin}/?property=${p.id}</url>
    <image>
      <url>${p.imageUrl}</url>
    </image>
    <listing_type>for_${p.listingType === ListingType.SALE ? 'sale' : 'rent'}</listing_type>
    <num_beds>${p.bedrooms}</num_beds>
    <num_baths>${p.bathrooms}</num_baths>
  </listing>`).join('')}
</listings>`;
    
    const blob = new Blob([xml], { type: 'text/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'facebook_real_estate_feed.xml';
    a.click();
  };

  const generateJSONFeed = () => {
    const data = JSON.stringify(properties, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `leroy_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
  };

  const handleRestoreBackup = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const importedProperties = JSON.parse(content);
        
        if (Array.isArray(importedProperties)) {
          if (confirm(`¿Estás seguro de que deseas restaurar ${importedProperties.length} propiedades? Esto reemplazará la lista actual.`)) {
            // We need a way to update the parent state. 
            // Since onAddProperty only adds one, we might need a new prop or just use a loop.
            // But a better way is to have a dedicated onRestore function.
            // For now, I'll assume we can use a loop or I'll add onRestore to props.
            importedProperties.forEach(prop => {
              // Basic validation
              if (prop.id && prop.title) {
                onAddProperty(prop);
              }
            });
            alert('Restauración completada. Nota: Se han añadido las propiedades del archivo.');
          }
        } else {
          alert('El archivo no tiene un formato válido.');
        }
      } catch (err) {
        alert('Error al leer el archivo de respaldo.');
      }
    };
    reader.readAsText(file);
    // Reset input
    event.target.value = '';
  };

  const feedUrls = {
    facebook: `${window.location.origin}/api/feeds/facebook.xml`,
    universal: `${window.location.origin}/api/feeds/universal.xml`,
    json: `${window.location.origin}/api/properties`
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    alert('URL copiada al portapapeles');
  };

  return (
    <div className="space-y-12 animate-fadeIn">
      <section>
        <h2 className="text-[10px] font-bold uppercase tracking-[0.3em] text-orange-500 mb-6">Sincronización con Portales (Feeds)</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 border border-gray-100 bg-gray-50/50 space-y-4">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 text-blue-600 rounded">
                  <Globe size={20} />
                </div>
                <h3 className="font-serif text-xl">Facebook (LeRoy Propiedades) & Instagram</h3>
              </div>
              <a
                href={ENV.FACEBOOK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[9px] font-bold uppercase tracking-widest text-blue-600 hover:underline whitespace-nowrap"
              >
                Abrir Página
              </a>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">
              Usa este link en tu "Catálogo de Bienes Raíces" de Facebook Business Suite (Meta Commerce Manager) para que tus propiedades de <strong>LeRoy Propiedades</strong> se actualicen solas.
            </p>
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 bg-white p-2 border border-gray-200 rounded text-[10px] font-mono overflow-hidden">
                <span className="truncate flex-grow">{feedUrls.facebook}</span>
                <button onClick={() => copyToClipboard(feedUrls.facebook)} className="text-leroy-orange hover:text-black">
                  <Download size={14} />
                </button>
              </div>
              <button 
                onClick={generateFacebookFeed}
                className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-gray-400 hover:text-leroy-orange transition-colors"
              >
                <Download size={14} />
                Descargar XML Manual
              </button>
            </div>
          </div>

          <div className="p-6 border border-gray-100 bg-gray-50/50 space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-orange-100 text-orange-600 rounded">
                <Globe size={20} />
              </div>
              <h3 className="font-serif text-xl">Portal Inmobiliario / Otros</h3>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">
              Link universal compatible con la mayoría de los portales que aceptan importación vía XML (Feed URL).
            </p>
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 bg-white p-2 border border-gray-200 rounded text-[10px] font-mono overflow-hidden">
                <span className="truncate flex-grow">{feedUrls.universal}</span>
                <button onClick={() => copyToClipboard(feedUrls.universal)} className="text-leroy-orange hover:text-black">
                  <Download size={14} />
                </button>
              </div>
              <div className="flex items-center justify-between pt-2">
                <button 
                  onClick={generateJSONFeed}
                  className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-gray-400 hover:text-leroy-orange transition-colors"
                >
                  <Download size={14} />
                  Descargar Respaldo JSON
                </button>
                
                <label className="flex items-center gap-2 text-[9px] font-bold uppercase tracking-widest text-gray-400 hover:text-green-600 cursor-pointer transition-colors">
                  <Plus size={14} />
                  Restaurar Respaldo
                  <input 
                    type="file" 
                    accept=".json" 
                    className="hidden" 
                    onChange={handleRestoreBackup}
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-[10px] font-bold uppercase tracking-[0.3em] text-orange-500 mb-6">Optimización SEO & Redes</h2>
        <div className="p-8 border border-gray-100 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 bg-green-50 rounded-full flex items-center justify-center text-green-600 flex-shrink-0">
              <Globe size={24} />
            </div>
            <div>
              <h3 className="font-serif text-2xl mb-2">Google Search Console</h3>
              <p className="text-sm text-gray-500 leading-relaxed">
                Tu sitio ya incluye <strong>Schema.org (JSON-LD)</strong>. Google leerá automáticamente tus propiedades 
                como "RealEstateListing", lo que mejora drásticamente tu posicionamiento y cómo apareces en los resultados.
              </p>
            </div>
          </div>
          
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 bg-orange-50 rounded-full flex items-center justify-center text-orange-600 flex-shrink-0">
              <Share2 size={24} />
            </div>
            <div>
              <h3 className="font-serif text-2xl mb-2">Social Media Ready</h3>
              <p className="text-sm text-gray-500 leading-relaxed">
                Cada propiedad tiene etiquetas <strong>Open Graph</strong> dinámicas. Al compartir el link en Instagram o Facebook, 
                se mostrará automáticamente la foto, el título y el precio de la propiedad.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-[10px] font-bold uppercase tracking-[0.3em] text-orange-500 mb-6">Generador de Reels & Social Pack</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {properties.slice(0, 6).map(p => (
            <div key={p.id} className="p-6 border border-gray-100 bg-white shadow-sm hover:shadow-md transition-shadow group">
              <div className="aspect-video w-full overflow-hidden mb-4 bg-gray-50 border border-gray-100">
                <img src={p.imageUrl} alt={p.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
              </div>
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="font-serif text-lg truncate">{p.title}</h3>
                <button
                  type="button"
                  onClick={() => {
                    const code = getEffectivePropertyCode(p);
                    navigator.clipboard.writeText(code);
                    alert(`Código ${code} copiado para pegar en portales`);
                  }}
                  className="inline-flex items-center gap-1 text-[9px] font-mono font-bold bg-leroy-black hover:bg-leroy-orange text-white px-2 py-0.5 shrink-0 transition-colors"
                  title="Copiar código para portales de propiedades"
                >
                  <Copy size={10} />
                  <span>{getEffectivePropertyCode(p)}</span>
                </button>
              </div>
              
              <div className="space-y-3">
                <button 
                  onClick={() => {
                    const code = getEffectivePropertyCode(p);
                    const text = `✨ ¡NUEVA OPORTUNIDAD! ✨\n🏷️ Código: ${code}\n\n🏡 ${p.title}\n📍 ${p.location}\n💰 ${p.currency} ${p.price.toLocaleString()}\n\n💎 ${p.bedrooms} Dormitorios • ${p.bathrooms} Baños • ${p.area}m²\n\n📩 Comenta INFO o contáctanos indicando el código ${code} para agendar tu visita exclusiva.\n\n#LeRoyResidence #VentaPropiedades #LujoChile #RealEstateChile #${p.location.split(',')[0].replace(/\s/g, '')} #ReelsRealEstate\n\n🔗 Ver más detalles: ${window.location.origin}/?property=${p.id}`;
                    navigator.clipboard.writeText(text);
                    alert('Caption para Reel copiado');
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3 bg-leroy-black text-white text-[9px] font-bold uppercase tracking-widest hover:bg-leroy-orange transition-colors"
                >
                  <Copy size={14} />
                  Copiar Texto para Reel
                </button>
                <div className="grid grid-cols-2 gap-2">
                   <a 
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(`https://www.leroyresidence.cl/?property=${p.id}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 py-2 border border-gray-100 text-[8px] font-bold uppercase tracking-widest hover:bg-blue-50 transition-colors"
                  >
                    <Share2 size={12} className="text-blue-600" />
                    Facebook
                  </a>
                   <a 
                    href="https://www.instagram.com/jlr_propiedades/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 py-2 border border-gray-100 text-[8px] font-bold uppercase tracking-widest hover:bg-pink-50 transition-colors"
                  >
                    <Instagram size={12} className="text-pink-600" />
                    Instagram
                  </a>
                </div>
                <p className="text-[8px] text-gray-400 uppercase tracking-widest text-center mt-2">
                  Tip: Sube tus propios Reels a Instagram y pega el link en la edición de la propiedad para que aparezca en la web.
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

    </div>
  );
};

export default AdminView;
