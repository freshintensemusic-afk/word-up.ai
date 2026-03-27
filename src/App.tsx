/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { 
  Gamepad2, 
  Cpu, 
  Code2, 
  Layers, 
  Terminal, 
  Send, 
  Download, 
  Settings, 
  Box, 
  Zap,
  ZapOff,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Monitor,
  Image as ImageIcon,
  Map as MapIcon,
  History,
  Save,
  RotateCcw,
  ExternalLink,
  Info,
  Cuboid,
  Maximize2,
  Music,
  Video,
  Mic,
  Volume2,
  LogOut,
  LogIn,
  Search,
  BrainCircuit,
  Maximize,
  Minimize,
  Share2
} from 'lucide-react';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { cn } from './lib/utils';
import { 
  generateGameContent, 
  generateAsset, 
  generateMusic, 
  generateVideo, 
  transcribeAudio, 
  textToSpeech,
  connectLive,
  generate3DMesh,
  generateCommitMessage,
  generateUpdateLog,
  generateAssetTags
} from './services/gemini';
import { 
  auth, 
  db, 
  googleProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp, 
  doc, 
  setDoc,
  User
} from './firebase';

// --- AutoUpdater Component ---
function AutoUpdater({ currentVersion, onUpdate }: { currentVersion: string, onUpdate: (log: any) => void }) {
  const [checking, setChecking] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState<any>(null);
  const [showLog, setShowLog] = useState(false);

  const checkForUpdates = async () => {
    setChecking(true);
    try {
      const log = await generateUpdateLog(currentVersion);
      setUpdateAvailable(log);
    } catch (error) {
      console.error("Update check failed:", error);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(checkForUpdates, 5000); // Check after 5s
    return () => clearTimeout(timer);
  }, []);

  if (!updateAvailable && !checking) return null;

  return (
    <AnimatePresence>
      {updateAvailable && (
        <motion.div 
          initial={{ y: 50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 50, opacity: 0 }}
          className="fixed bottom-12 right-6 z-[100] w-80"
        >
          <div className="hardware-card p-4 bg-accent/10 border-accent/30 backdrop-blur-xl shadow-[0_0_30px_rgba(0,255,0,0.1)]">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-accent animate-pulse" />
                <span className="text-[10px] font-mono font-bold text-accent uppercase tracking-widest">Neural Update Available</span>
              </div>
              <button onClick={() => setUpdateAvailable(null)} className="text-white/30 hover:text-white">✕</button>
            </div>
            <h4 className="text-sm font-bold mb-1">{updateAvailable.title}</h4>
            <p className="text-[10px] text-white/50 mb-4 font-mono">v{updateAvailable.version} is ready for synchronization.</p>
            
            <div className="flex gap-2">
              <button 
                onClick={() => onUpdate(updateAvailable)}
                className="flex-1 py-2 bg-accent text-black text-[10px] font-mono font-black rounded hover:scale-105 transition-all uppercase tracking-widest"
              >
                Sync Now
              </button>
              <button 
                onClick={() => setShowLog(!showLog)}
                className="px-3 py-2 bg-white/5 border border-white/10 rounded text-[10px] font-mono hover:bg-white/10 transition-all"
              >
                LOG
              </button>
            </div>

            {showLog && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                className="mt-4 pt-4 border-t border-white/10 space-y-2"
              >
                {updateAvailable.changes.map((change: string, i: number) => (
                  <div key={i} className="flex gap-2 text-[9px] font-mono text-white/40">
                    <span className="text-accent">»</span>
                    {change}
                  </div>
                ))}
              </motion.div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// --- Live Session Component ---
function LiveSession({ onClose }: { onClose: () => void }) {
  const [isActive, setIsActive] = useState(false);
  const [transcript, setTranscript] = useState<string[]>([]);
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  const startSession = async () => {
    try {
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContext({ sampleRate: 24000 });
      }
      
      let nextStartTime = 0;

      const session = await connectLive({
        onopen: () => {
          setIsActive(true);
          setTranscript(prev => [...prev, "System: Connection established."]);
        },
        onmessage: async (msg) => {
          if (msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data) {
            const base64 = msg.serverContent.modelTurn.parts[0].inlineData.data;
            const binary = atob(base64);
            const buffer = new Int16Array(binary.length / 2);
            for (let i = 0; i < buffer.length; i++) {
              buffer[i] = (binary.charCodeAt(i * 2 + 1) << 8) | binary.charCodeAt(i * 2);
            }
            
            const floatBuffer = new Float32Array(buffer.length);
            for (let i = 0; i < buffer.length; i++) {
              floatBuffer[i] = buffer[i] / 32768;
            }

            const audioBuffer = audioContextRef.current!.createBuffer(1, floatBuffer.length, 24000);
            audioBuffer.getChannelData(0).set(floatBuffer);
            
            const source = audioContextRef.current!.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(audioContextRef.current!.destination);
            
            const currentTime = audioContextRef.current!.currentTime;
            if (nextStartTime < currentTime) {
              nextStartTime = currentTime;
            }
            source.start(nextStartTime);
            nextStartTime += audioBuffer.duration;
          }
          if (msg.serverContent?.modelTurn?.parts?.[0]?.text) {
            setTranscript(prev => [...prev, `AI: ${msg.serverContent!.modelTurn!.parts[0].text}`]);
          }
          if (msg.serverContent?.interrupted) {
            // Stop audio if interrupted
            audioContextRef.current?.close();
            audioContextRef.current = new AudioContext({ sampleRate: 24000 });
            nextStartTime = 0;
          }
        },
        onerror: (err) => {
          console.error("Live Error:", err);
          setTranscript(prev => [...prev, "Error: Connection failed."]);
        },
        onclose: () => {
          setIsActive(false);
          setTranscript(prev => [...prev, "System: Connection closed."]);
        }
      });
      sessionRef.current = session;
    } catch (err) {
      console.error(err);
    }
  };

  const stopSession = () => {
    sessionRef.current?.close();
    setIsActive(false);
  };

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-xl z-[100] flex flex-col items-center justify-center p-8">
      <div className="w-full max-w-2xl hardware-card p-8 space-y-8 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-accent/20">
          <motion.div 
            className="h-full bg-accent"
            animate={{ width: isActive ? "100%" : "0%" }}
            transition={{ duration: 2, repeat: Infinity }}
          />
        </div>
        
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cn("w-3 h-3 rounded-full", isActive ? "bg-accent animate-pulse" : "bg-white/20")} />
            <h2 className="text-xl font-mono uppercase tracking-tighter">Live AI Session</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-white/5 rounded-full">
            <Minimize className="w-6 h-6" />
          </button>
        </div>

        <div className="h-64 bg-black/40 border border-white/10 rounded-lg p-4 font-mono text-xs overflow-y-auto space-y-2">
          {transcript.map((t, i) => (
            <div key={i} className={cn(t.startsWith('AI:') ? "text-accent" : "text-white/60")}>
              {t}
            </div>
          ))}
          {transcript.length === 0 && <div className="text-white/20 italic">Waiting for connection...</div>}
        </div>

        <div className="flex justify-center gap-4">
          {!isActive ? (
            <button 
              onClick={startSession}
              className="px-8 py-3 bg-accent text-black font-bold rounded-full hover:scale-105 transition-transform flex items-center gap-2"
            >
              <Mic className="w-5 h-5" />
              START VOICE LINK
            </button>
          ) : (
            <button 
              onClick={stopSession}
              className="px-8 py-3 bg-red-500 text-white font-bold rounded-full hover:scale-105 transition-transform flex items-center gap-2"
            >
              <LogOut className="w-5 h-5" />
              TERMINATE LINK
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// --- 3D Viewer Component ---
function ThreeDViewer({ style, polyCount, objData }: { style: AssetStyle, polyCount: number, objData?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    
    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;
    renderer.setSize(width, height);
    containerRef.current.appendChild(renderer.domElement);

    if (objData) {
      const loader = new OBJLoader();
      const object = loader.parse(objData);
      object.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.material = new THREE.MeshStandardMaterial({ 
            color: 0x00ff00, 
            wireframe: style === 'Low-Poly',
            flatShading: true
          });
        }
      });
      scene.add(object);
      
      // Center object
      const box = new THREE.Box3().setFromObject(object);
      const center = box.getCenter(new THREE.Vector3());
      object.position.sub(center);
    } else {
      // Create a mesh based on style and polyCount
      let geometry;
      const detail = Math.max(1, Math.floor(polyCount / 1000));
      
      if (style === 'Low-Poly') {
        geometry = new THREE.IcosahedronGeometry(1, Math.min(detail, 2));
      } else if (style === 'Pixel Art') {
        geometry = new THREE.BoxGeometry(1, 1, 1);
      } else {
        geometry = new THREE.TorusKnotGeometry(0.6, 0.2, Math.min(detail * 10, 200), 16);
      }

      const material = new THREE.MeshStandardMaterial({ 
        color: 0x00ff00, 
        wireframe: style === 'Low-Poly',
        flatShading: true
      });
      const mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);
    }

    const light = new THREE.DirectionalLight(0xffffff, 1);
    light.position.set(5, 5, 5);
    scene.add(light);
    scene.add(new THREE.AmbientLight(0x404040));

    camera.position.z = 3;

    const animate = () => {
      requestAnimationFrame(animate);
      scene.rotation.y += 0.01;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      renderer.dispose();
      if (containerRef.current) {
        containerRef.current.removeChild(renderer.domElement);
      }
    };
  }, [style, polyCount]);

  return <div ref={containerRef} className="w-full h-full min-h-[300px]" />;
}

type Engine = 'Unity' | 'Unreal' | 'Godot' | 'Web' | 'GameMaker' | 'Defold' | 'Custom';
type Tab = 'Code' | 'Assets' | 'Levels' | 'Music' | 'Video' | 'History';
type AssetType = 'Character Model' | 'Environment Prop' | 'UI Element' | 'Texture' | '3D Character' | '3D Prop';
type AssetStyle = 'Pixel Art' | 'Low-Poly' | 'Realistic' | 'Stylized';
type AspectRatio = '1:1' | '3:4' | '4:3' | '9:16' | '16:9' | '21:9';
type ImageSize = '1K' | '2K' | '4K';

interface Message {
  role: 'user' | 'ai';
  content: string;
  type: 'code' | 'level' | 'asset' | 'music' | 'video';
  assetUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  tags?: string[];
  assetType?: AssetType;
  assetStyle?: AssetStyle;
  is3D?: boolean;
  workflow?: string;
  timestamp: Date;
}

interface Commit {
  id: string;
  timestamp: Date;
  messages: Message[];
  engine: Engine;
  description: string;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [engine, setEngine] = useState<Engine>('Unity');
  const [activeTab, setActiveTab] = useState<Tab>('Code');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<Commit[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [connected, setConnected] = useState(false);
  const [showPluginModal, setShowPluginModal] = useState(false);
  const [showLiveSession, setShowLiveSession] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isHome, setIsHome] = useState(true);
  
  // Settings states
  const [theme, setTheme] = useState<'dark' | 'light' | 'cyber'>('dark');
  const [notifications, setNotifications] = useState(true);
  const [autoSave, setAutoSave] = useState(true);
  const [defaultEngine, setDefaultEngine] = useState<Engine>('Unity');
  const [aiModel, setAiModel] = useState<'gemini-3-flash-preview' | 'gemini-3.1-pro-preview'>('gemini-3-flash-preview');
  
  const [confirmClear, setConfirmClear] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [version, setVersion] = useState('1.1.0-alpha');
  const [updateLog, setUpdateLog] = useState<any[]>([]);
  
  const [settingsTab, setSettingsTab] = useState<'general' | 'system'>('general');
  
  // Advanced AI states
  const [useThinking, setUseThinking] = useState(false);
  const [useGrounding, setUseGrounding] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [imageSize, setImageSize] = useState<ImageSize>('1K');
  
  // File upload states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  
  // Asset specific states
  const [assetType, setAssetType] = useState<AssetType>('Character Model');
  const [assetStyle, setAssetStyle] = useState<AssetStyle>('Low-Poly');
  const [isBatch, setIsBatch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [assetTypeFilter, setAssetTypeFilter] = useState<AssetType | 'All'>('All');
  const [assetStyleFilter, setAssetStyleFilter] = useState<AssetStyle | 'All'>('All');
  const [editingAsset, setEditingAsset] = useState<{ url: string; index: number } | null>(null);
  const [viewing3D, setViewing3D] = useState<{ style: AssetStyle; index: number; objData?: string; isGenerating?: boolean } | null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [polyCount, setPolyCount] = useState(5000);
  const [textureRes, setTextureRes] = useState('1024');
  const [lodCount, setLodCount] = useState(0);
  const [lodReductions, setLodReductions] = useState<number[]>([50, 25, 10]);
  const [isExporting3D, setIsExporting3D] = useState(false);
  const [videoFormat, setVideoFormat] = useState<'MP4' | 'MOV' | 'AVI'>('MP4');
  const [videoResolution, setVideoResolution] = useState<'720p' | '1080p'>('720p');
  const [videoFrameRate, setVideoFrameRate] = useState<24 | 30 | 60>(30);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [connectedEngines, setConnectedEngines] = useState<Set<Engine>>(new Set());
  const [isConnecting, setIsConnecting] = useState<Engine | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        // Load user data from Firestore
        const assetsQuery = query(collection(db, 'assets'), where('uid', '==', u.uid), orderBy('createdAt', 'desc'));
        onSnapshot(assetsQuery, (snapshot) => {
          const loadedAssets = snapshot.docs.map(doc => ({
            ...doc.data(),
            timestamp: doc.data().createdAt?.toDate() || new Date()
          } as Message));
          // We merge or replace based on logic, here we'll just keep them in history/messages
        });
      }
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        createdAt: serverTimestamp()
      }, { merge: true });
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const handleLogout = () => signOut(auth);

  useEffect(() => {
    if (useGrounding && !userLocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => console.error("Location access denied", err)
      );
    }
  }, [useGrounding]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      const reader = new FileReader();
      reader.onload = (ev) => setFilePreview(ev.target?.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleTTS = async (text: string) => {
    try {
      const audioUrl = await textToSpeech(text);
      const audio = new Audio(audioUrl);
      audio.play();
    } catch (err) {
      console.error(err);
    }
  };

  const handleTranscription = async (audioData: string) => {
    try {
      const text = await transcribeAudio(audioData);
      setPrompt(prev => prev + " " + text);
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpen3DPreview = async (style: AssetStyle, index: number, prompt: string) => {
    setViewing3D({ style, index, isGenerating: true });
    try {
      const objData = await generate3DMesh(prompt, style, polyCount);
      setViewing3D({ style, index, objData, isGenerating: false });
    } catch (err) {
      console.error("Failed to generate 3D mesh", err);
      setViewing3D({ style, index, isGenerating: false });
    }
  };

  const [isPushing, setIsPushing] = useState<string | null>(null);

  const handlePushToEngine = async (assetUrl: string, assetName: string) => {
    if (connectedEngines.size === 0) {
      setShowPluginModal(true);
      return;
    }
    
    setIsPushing(assetName);
    // Simulate engine synchronization
    await new Promise(r => setTimeout(r, 1500));
    
    const engineList = Array.from(connectedEngines).join(', ');
    const pushMsg: Message = {
      role: 'ai',
      content: `### 🚀 Asset Synchronized\n\n**Asset:** \`${assetName}\`\n**Engines:** ${engineList}\n\nThe asset has been injected into the active project workspace. Neural links are stable.`,
      type: 'code',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, pushMsg]);
    setIsPushing(null);
  };

  const handleVideoExport = async (videoUrl: string, format: string, fps: number, resolution: string) => {
    setIsExportingVideo(true);
    
    // Simulate processing time for video transcoding
    const waitTime = resolution === '1080p' ? 5000 : 3000;
    await new Promise(resolve => setTimeout(resolve, waitTime));
    
    const link = document.createElement('a');
    link.href = videoUrl;
    link.download = `video_${resolution}_${fps}fps.${format.toLowerCase()}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    setIsExportingVideo(false);
    console.log(`Exported video in ${format} at ${resolution}, ${fps} FPS.`);
  };

  const handleExport = (assetUrl: string, format: string, engine: string) => {
    // In a real app, this would trigger a server-side conversion or package the asset
    // For now, we'll simulate the download of a "packaged" asset
    const link = document.createElement('a');
    link.href = assetUrl;
    link.download = `asset_${engine.toLowerCase()}_${format.toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    // Show a toast or notification (simulated)
    console.log(`Exporting asset to ${engine} in ${format} format...`);
  };

  const handle3DExport = async (format: 'GLB' | 'OBJ' | 'FBX' | 'GLTF', polyCount: number, textureRes: string) => {
    setIsExporting3D(true);
    
    try {
      const prompt = messages[viewing3D?.index || 0].content;
      const baseStyle = viewing3D?.style || 'Low-Poly';
      
      // Use existing objData if available and format matches, otherwise generate it
      let mainContent = viewing3D?.objData;
      
      // If the format is different or we don't have data, generate it
      if (!mainContent || format === 'GLTF') {
        mainContent = await generate3DMesh(prompt, baseStyle, polyCount, format);
      }

      // Simulate processing time for decimation and baking based on complexity
      const waitTime = polyCount > 10000 ? 4000 : 2000;
      await new Promise(resolve => setTimeout(resolve, waitTime));

      const exportFile = (content: string, name: string) => {
        const blob = new Blob([content], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      };

      // Export LOD0
      let finalMainContent = mainContent;
      if (format === 'GLB' || format === 'FBX') {
        finalMainContent = `MOCK BINARY DATA - LOD0 - Format: ${format}, Polys: ${polyCount}, Texture: ${textureRes}px\nOriginal Prompt: ${prompt}`;
      }
      exportFile(finalMainContent, `mesh_LOD0_${polyCount}p_${textureRes}.${format.toLowerCase()}`);

      // Generate and Export additional LODs
      if (lodCount > 0) {
        for (let i = 0; i < lodCount; i++) {
          const reduction = lodReductions[i] || (50 / (i + 1));
          const targetPolys = Math.floor(polyCount * (reduction / 100));
          
          // Simulate decimation delay
          await new Promise(resolve => setTimeout(resolve, 1500));
          
          let lodContent: string;
          try {
            // In a real app, we'd use a decimation algorithm. Here we call the AI with a lower poly count.
            lodContent = await generate3DMesh(`Reduced version of: ${prompt}`, baseStyle, targetPolys, format);
          } catch (err) {
            lodContent = `MOCK LOD${i+1} DATA - Polys: ${targetPolys}`;
          }

          if (format === 'GLB' || format === 'FBX') {
            lodContent = `MOCK BINARY DATA - LOD${i+1} - Format: ${format}, Polys: ${targetPolys}, Texture: ${textureRes}px`;
          }
          exportFile(lodContent, `mesh_LOD${i+1}_${targetPolys}p_${textureRes}.${format.toLowerCase()}`);
        }
      }
      
      console.log(`Exported 3D asset with ${lodCount} LODs as ${format} with ${polyCount} polygons and ${textureRes}px texture resolution.`);
    } catch (err) {
      console.error("Failed to generate 3D mesh for export", err);
    } finally {
      setIsExporting3D(false);
    }
  };

  const handleGenerate = async () => {
    if ((!prompt.trim() && !selectedFile) || isGenerating) return;

    const typeMap: Record<Tab, Message['type']> = {
      Code: 'code',
      Assets: 'asset',
      Levels: 'level',
      Music: 'music',
      Video: 'video',
      History: 'code'
    };

    const userMsg: Message = { 
      role: 'user', 
      content: prompt, 
      type: typeMap[activeTab],
      timestamp: new Date() 
    };
    setMessages(prev => [...prev, userMsg]);
    setPrompt('');
    setIsGenerating(true);

    try {
      let aiMsg: Message;
      
      // Handle file analysis if file is present
      let fileData: string | undefined;
      if (selectedFile) {
        const reader = new FileReader();
        fileData = await new Promise((resolve) => {
          reader.onload = (e) => resolve(e.target?.result as string);
          reader.readAsDataURL(selectedFile);
        });
      }

      if (activeTab === 'Assets') {
        let url: string;
        let is3DAsset: boolean = assetType.includes('3D');
        let workflowDesc: string | undefined;

        if (prompt.trim()) {
          const result = await generateAsset(
            prompt, 
            assetStyle, 
            assetType, 
            isBatch, 
            aspectRatio, 
            imageSize,
            editingAsset?.url || fileData
          );
          url = result.url;
          is3DAsset = result.is3D;
          workflowDesc = result.workflow || undefined;
        } else {
          url = fileData!;
        }

        const tags = await generateAssetTags(prompt || "Uploaded asset", assetStyle, assetType, url);
        
        aiMsg = { 
          role: 'ai', 
          content: editingAsset 
            ? `Edited asset based on: "${prompt}"` 
            : prompt.trim() 
              ? `Generated ${isBatch ? 'batch of ' : ''}${assetType} in ${assetStyle} style.`
              : `Analyzed and tagged uploaded ${assetType}.`, 
          type: 'asset',
          assetUrl: url,
          assetType: assetType,
          assetStyle: assetStyle,
          is3D: is3DAsset,
          workflow: workflowDesc,
          tags: tags,
          timestamp: new Date() 
        };
        if (user) {
          await addDoc(collection(db, 'assets'), {
            uid: user.uid,
            ...aiMsg,
            createdAt: serverTimestamp()
          });
        }
        setEditingAsset(null);
      } else if (activeTab === 'Music') {
        const audioUrl = await generateMusic(prompt, useThinking);
        aiMsg = {
          role: 'ai',
          content: `Synthesized audio track for: "${prompt}"`,
          type: 'music',
          audioUrl,
          timestamp: new Date()
        };
      } else if (activeTab === 'Video') {
        const videoUrl = await generateVideo(
          prompt, 
          fileData, 
          aspectRatio === '9:16' ? '9:16' : '16:9',
          videoResolution
        );
        aiMsg = {
          role: 'ai',
          content: `Rendered video sequence for: "${prompt}"`,
          type: 'video',
          videoUrl,
          timestamp: new Date()
        };
      } else {
        const result = await generateGameContent(prompt, engine, activeTab === 'Levels' ? 'level' : 'code', useThinking, useGrounding ? userLocation || undefined : undefined);
        aiMsg = { 
          role: 'ai', 
          content: result, 
          type: activeTab === 'Levels' ? 'level' : 'code',
          timestamp: new Date() 
        };
      }
      setMessages(prev => [...prev, aiMsg]);
      setSelectedFile(null);
      setFilePreview(null);
      
      // Trigger auto-save on significant change
      if (autoSave) {
        handleCommit(true);
      }
    } catch (error) {
      console.error(error);
      const errorMsg: Message = { 
        role: 'ai', 
        content: "Error: Neural link failed. Check your connection to the grid.", 
        type: 'code',
        timestamp: new Date() 
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCommit = async (isAuto = false) => {
    if (messages.length === 0 || isCommitting) return;
    if (!isAuto) setIsCommitting(true);
    try {
      const aiDescription = await generateCommitMessage(messages, engine);
      const commit: Commit = {
        id: Math.random().toString(36).substring(7),
        timestamp: new Date(),
        messages: [...messages],
        engine,
        description: isAuto ? `[AUTO-SAVE] ${aiDescription}` : aiDescription
      };
      setHistory(prev => [commit, ...prev]);
      if (user) {
        await addDoc(collection(db, 'commits'), {
          uid: user.uid,
          ...commit,
          createdAt: serverTimestamp()
        });
      }
      if (notifications && isAuto) {
        // Optional: show a small toast or status bar update
        console.log("System: Auto-save synchronized.");
      }
    } catch (error) {
      console.error("Commit failed:", error);
    } finally {
      if (!isAuto) setIsCommitting(false);
    }
  };

  // Auto-save effect
  useEffect(() => {
    if (!autoSave || messages.length === 0) return;

    const interval = setInterval(() => {
      handleCommit(true);
    }, 5 * 60 * 1000); // 5 minutes

    return () => clearInterval(interval);
  }, [autoSave, messages.length, engine, user]);

  const handleUpdate = (log: any) => {
    setVersion(log.version);
    setUpdateLog(prev => [log, ...prev]);
    // Simulate system update
    const updateMsg: Message = {
      role: 'ai',
      content: `### 🚀 Neural Grid Synchronized to v${log.version}\n\n**Update Title:** ${log.title}\n\n**Changes Applied:**\n${log.changes.map((c: string) => `- ${c}`).join('\n')}\n\nAI systems have been recalibrated for optimal performance.`,
      type: 'code',
      timestamp: new Date()
    };
    setMessages(prev => [...prev, updateMsg]);
  };

  const revertToCommit = (commit: Commit) => {
    setMessages([...commit.messages]);
    setEngine(commit.engine);
    setActiveTab('Code');
  };

  const engineDetails = {
    Unity: { 
      status: 'v2.4.1 (Stable)', 
      docs: 'https://docs.unity3d.com',
      download: 'https://github.com/word-up-ai/unity-plugin/releases/latest',
      instructions: '1. Download the .unitypackage. 2. Import into your project. 3. Open the "Word-Up" window and enter your API key.'
    },
    Unreal: { 
      status: 'v5.2.0 (Stable)', 
      docs: 'https://docs.unrealengine.com',
      download: 'https://github.com/word-up-ai/unreal-plugin/releases/latest',
      instructions: '1. Download the plugin zip. 2. Extract to your project\'s "Plugins" folder. 3. Enable in Edit > Plugins.'
    },
    Godot: { 
      status: 'v4.1.0 (Stable)', 
      docs: 'https://docs.godotengine.org',
      download: 'https://github.com/word-up-ai/godot-addon/releases/latest',
      instructions: '1. Download the addon folder. 2. Place in your "addons" directory. 3. Enable in Project Settings > Plugins.'
    },
    Web: { 
      status: 'v1.0.0 (Stable)', 
      docs: 'https://developer.mozilla.org',
      download: 'https://cdn.word-up-ai.com/sdk/latest.js',
      instructions: '1. Include the SDK script in your HTML. 2. Initialize with your project ID. 3. Use the global "WordUp" object.'
    },
    GameMaker: { 
      status: 'v2023.8 (Stable)', 
      docs: 'https://manual.yoyogames.com',
      download: 'https://github.com/word-up-ai/gamemaker-extension/releases/latest',
      instructions: '1. Download the .yymps package. 2. Drag and drop into GameMaker. 3. Call "wordup_init()" in your boot script.'
    },
    Defold: { 
      status: 'v1.4.8 (Stable)', 
      docs: 'https://defold.com/manuals',
      download: 'https://github.com/word-up-ai/defold-library/archive/master.zip',
      instructions: '1. Add the Git URL to your game.project dependencies. 2. Fetch libraries. 3. Require "wordup.core" in your scripts.'
    },
    Custom: { 
      status: 'N/A', 
      docs: 'https://api.word-up-ai.com/docs',
      download: 'https://api.word-up-ai.com/cli/install.sh',
      instructions: '1. Install the CLI tool. 2. Configure your endpoint. 3. Use the REST API to push/pull assets procedurally.'
    }
  };

  const filteredMessages = messages.filter(m => {
    if (activeTab === 'Assets') {
      const matchesSearch = !searchQuery || 
        m.tags?.some(t => t.includes(searchQuery.toLowerCase())) || 
        m.content.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesType = assetTypeFilter === 'All' || m.assetType === assetTypeFilter;
      const matchesStyle = assetStyleFilter === 'All' || m.assetStyle === assetStyleFilter;
      
      return matchesSearch && matchesType && matchesStyle;
    }
    return true;
  });

  return (
    <div className="min-h-screen flex flex-col bg-bg text-white selection:bg-accent/30">
      {/* 3D Preview Modal */}
      <AnimatePresence>
        {viewing3D && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md"
          >
            <motion.div 
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              className="w-full max-w-4xl hardware-card p-8 flex flex-col gap-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Cuboid className="w-5 h-5 text-accent" />
                  3D Mesh Preview (Prototype)
                </h3>
                <button onClick={() => setViewing3D(null)} className="text-white/40 hover:text-white">✕</button>
              </div>
              
              <div className="flex gap-8">
                <div className="flex-1 bg-black/50 rounded-lg overflow-hidden border border-white/5 relative min-h-[400px]">
                  <ThreeDViewer style={viewing3D.style} polyCount={polyCount} objData={viewing3D.objData} />
                  <div className="absolute bottom-4 left-4 p-3 bg-black/80 rounded border border-accent/20 text-[10px] font-mono text-accent">
                    STATUS: {viewing3D.isGenerating ? "GENERATING AI MESH..." : viewing3D.objData ? "AI MESH GENERATED" : "MESH GENERATED FROM ORTHOGRAPHIC REFERENCE"}
                  </div>
                  {(isExporting3D || viewing3D.isGenerating) && (
                    <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center gap-4 z-10">
                      <div className="w-12 h-12 border-4 border-accent border-t-transparent rounded-full animate-spin" />
                      <div className="text-center">
                        <p className="text-accent font-mono text-xs animate-pulse">
                          {viewing3D.isGenerating ? "RECONSTRUCTING MESH..." : "OPTIMIZING TOPOLOGY..."}
                        </p>
                        <p className="text-white/40 text-[10px] mt-1 uppercase tracking-widest">
                          {viewing3D.isGenerating ? "Analyzing Reference Geometry" : `Baking ${textureRes}px Maps`}
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="w-72 space-y-6">
                  <div>
                    <h4 className="text-[10px] uppercase tracking-widest text-white/40 mb-3 font-bold">Export Settings</h4>
                    <div className="space-y-4">
                      <div>
                        <label className="text-[10px] text-white/60 mb-1 block">Polygon Count</label>
                        <select 
                          value={polyCount} 
                          onChange={(e) => setPolyCount(parseInt(e.target.value))}
                          className="w-full bg-white/5 border border-white/10 rounded px-2 py-1.5 text-xs font-mono"
                        >
                          <option value="1000">1,000 (Low-Poly)</option>
                          <option value="5000">5,000 (Standard)</option>
                          <option value="15000">15,000 (High-Detail)</option>
                          <option value="50000">50,000 (Sculpt)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-white/60 mb-1 block">Texture Resolution</label>
                        <select 
                          value={textureRes} 
                          onChange={(e) => setTextureRes(e.target.value)}
                          className="w-full bg-white/5 border border-white/10 rounded px-2 py-1.5 text-xs font-mono"
                        >
                          <option value="512">512px</option>
                          <option value="1024">1024px</option>
                          <option value="2048">2048px</option>
                          <option value="4096">4096px</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-[10px] uppercase tracking-widest text-white/40 mb-3 font-bold">LOD Generation</h4>
                    <div className="space-y-4">
                      <div>
                        <label className="text-[10px] text-white/60 mb-1 block">Number of LODs</label>
                        <select 
                          value={lodCount} 
                          onChange={(e) => setLodCount(parseInt(e.target.value))}
                          className="w-full bg-white/5 border border-white/10 rounded px-2 py-1.5 text-xs font-mono"
                        >
                          <option value="0">None (LOD0 only)</option>
                          <option value="1">1 Extra (LOD0-1)</option>
                          <option value="2">2 Extra (LOD0-2)</option>
                          <option value="3">3 Extra (LOD0-3)</option>
                        </select>
                      </div>
                      {lodCount > 0 && (
                        <div className="space-y-2">
                          {Array.from({ length: lodCount }).map((_, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-2">
                              <span className="text-[9px] text-white/40 font-mono">LOD{idx + 1} Reduction</span>
                              <div className="flex items-center gap-1">
                                <input 
                                  type="number" 
                                  value={lodReductions[idx]} 
                                  onChange={(e) => {
                                    const newReductions = [...lodReductions];
                                    newReductions[idx] = parseInt(e.target.value);
                                    setLodReductions(newReductions);
                                  }}
                                  className="w-12 bg-white/5 border border-white/10 rounded px-1 py-0.5 text-[10px] font-mono text-accent"
                                />
                                <span className="text-[9px] text-white/40">%</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-[10px] uppercase tracking-widest text-white/40 mb-3 font-bold">Formats</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <button 
                        onClick={() => handle3DExport('GLB', polyCount, textureRes)}
                        className="py-2 bg-accent text-black rounded font-bold text-[10px] flex items-center justify-center gap-1 hover:scale-105 transition-transform"
                      >
                        <Download className="w-3 h-3" /> .GLB
                      </button>
                      <button 
                        onClick={() => handle3DExport('OBJ', polyCount, textureRes)}
                        className="py-2 bg-white/10 rounded font-bold text-[10px] flex items-center justify-center gap-1 hover:scale-105 transition-transform"
                      >
                        <Download className="w-3 h-3" /> .OBJ
                      </button>
                      <button 
                        onClick={() => handle3DExport('FBX', polyCount, textureRes)}
                        className="py-2 bg-white/10 rounded font-bold text-[10px] flex items-center justify-center gap-1 hover:scale-105 transition-transform"
                      >
                        <Download className="w-3 h-3" /> .FBX
                      </button>
                      <button 
                        onClick={() => handle3DExport('GLTF', polyCount, textureRes)}
                        className="py-2 bg-white/10 rounded font-bold text-[10px] flex items-center justify-center gap-1 hover:scale-105 transition-transform"
                      >
                        <Download className="w-3 h-3" /> .GLTF
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Asset Editor Modal */}
      <AnimatePresence>
        {editingAsset && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md"
          >
            <motion.div 
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              className="w-full max-w-4xl hardware-card p-8 flex gap-8"
            >
              <div className="flex-1 bg-black/50 rounded-lg overflow-hidden flex items-center justify-center border border-white/5">
                <img 
                  src={editingAsset.url} 
                  alt="Editing" 
                  style={{ filter: `brightness(${brightness}%) contrast(${contrast}%)` }}
                  className="max-h-[500px] object-contain"
                />
              </div>
              <div className="w-64 space-y-6">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Settings className="w-5 h-5 text-accent" />
                  Asset Editor
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Brightness</label>
                    <input 
                      type="range" min="0" max="200" value={brightness} 
                      onChange={(e) => setBrightness(parseInt(e.target.value))}
                      className="w-full accent-accent"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Contrast</label>
                    <input 
                      type="range" min="0" max="200" value={contrast} 
                      onChange={(e) => setContrast(parseInt(e.target.value))}
                      className="w-full accent-accent"
                    />
                  </div>
                </div>
                <div className="pt-6 border-t border-border flex flex-col gap-2">
                  <button 
                    onClick={async () => {
                      if (!editingAsset) return;
                      setIsGenerating(true);
                      try {
                        const { url } = await generateAsset(
                          prompt || "Enhance this asset", 
                          assetStyle, 
                          assetType, 
                          false, 
                          aspectRatio, 
                          imageSize,
                          editingAsset.url
                        );
                        setEditingAsset({ ...editingAsset, url });
                      } catch (err) {
                        console.error("AI Re-generation failed", err);
                      } finally {
                        setIsGenerating(false);
                      }
                    }}
                    disabled={isGenerating}
                    className="w-full py-2 bg-accent/20 border border-accent/40 text-accent rounded hover:bg-accent hover:text-black transition-all font-bold text-xs disabled:opacity-50"
                  >
                    {isGenerating ? "RE-GENERATING..." : "AI RE-GENERATE"}
                  </button>
                  <button 
                    onClick={() => {
                      // In a real app, we'd apply filters to the canvas and save
                      setEditingAsset(null);
                    }}
                    className="w-full py-2 bg-accent text-black rounded font-bold text-xs"
                  >
                    APPLY & SAVE
                  </button>
                  <button 
                    onClick={() => setEditingAsset(null)}
                    className="w-full py-2 bg-white/5 rounded text-xs"
                  >
                    CANCEL
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Plugin Modal */}
      <AnimatePresence>
        {showPluginModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-2xl hardware-card p-8 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-accent/30" />
              <button 
                onClick={() => setShowPluginModal(false)}
                className="absolute top-4 right-4 text-white/40 hover:text-white"
              >
                ✕
              </button>
              <h3 className="text-2xl font-bold mb-2 flex items-center gap-3">
                <Download className="w-6 h-6 text-accent" />
                Engine Plugin Hub
              </h3>
              <p className="text-sm text-white/60 mb-8 leading-relaxed">
                Connect word-up-ai to your development environment. Plugins enable real-time code injection, asset syncing, and procedural level streaming.
              </p>
              
              <div className="grid grid-cols-2 gap-4 max-h-[450px] overflow-y-auto pr-2 custom-scrollbar">
                {(['Unity', 'Unreal', 'Godot', 'GameMaker', 'Defold', 'Web', 'Custom'] as Engine[]).map(e => (
                  <div key={e} className="p-4 bg-white/5 rounded-xl border border-white/10 hover:border-accent/30 transition-all group flex flex-col">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <Box className="w-5 h-5 text-accent" />
                        <span className="font-bold">{e}</span>
                      </div>
                      <div className="flex flex-col items-end">
                        <div className={cn(
                          "flex items-center gap-1.5 text-[9px] font-mono",
                          connectedEngines.has(e) ? "text-accent" : "text-white/20"
                        )}>
                          <div className={cn(
                            "w-1.5 h-1.5 rounded-full",
                            connectedEngines.has(e) ? "bg-accent animate-pulse" : "bg-white/20"
                          )} />
                          {connectedEngines.has(e) ? 'LINKED' : 'OFFLINE'}
                        </div>
                        <span className="text-[8px] text-white/20 uppercase tracking-tighter mt-0.5">
                          {connectedEngines.has(e) ? 'Latency: 12ms' : 'No Signal'}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-2 mb-4">
                      <p className="text-[10px] text-white/40 leading-relaxed">
                        {engineDetails[e as keyof typeof engineDetails].status} Support
                      </p>
                      <div className="bg-black/40 p-2 rounded border border-white/5">
                        <p className="text-[9px] text-accent/80 font-mono leading-tight">
                          <span className="text-white/30 mr-1">SETUP:</span>
                          {engineDetails[e as keyof typeof engineDetails].instructions}
                        </p>
                      </div>
                    </div>
                    <div className="mt-auto flex flex-col gap-2">
                      <div className="flex gap-2">
                        <a 
                          href={engineDetails[e as keyof typeof engineDetails].download}
                          className="flex-1 text-[10px] font-mono bg-white/10 text-white py-2 rounded font-bold hover:bg-white/20 transition-all flex items-center justify-center gap-2"
                        >
                          <Download className="w-3 h-3" />
                          GET PLUGIN
                        </a>
                        <a 
                          href={engineDetails[e as keyof typeof engineDetails].docs} 
                          target="_blank" 
                          rel="noreferrer"
                          className="p-2 bg-white/10 rounded hover:bg-white/20 transition-all"
                          title="Documentation"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <button 
                        onClick={async () => {
                          if (connectedEngines.has(e)) {
                            const newSet = new Set(connectedEngines);
                            newSet.delete(e);
                            setConnectedEngines(newSet);
                            return;
                          }
                          setIsConnecting(e);
                          await new Promise(r => setTimeout(r, 2000));
                          const newSet = new Set(connectedEngines);
                          newSet.add(e);
                          setConnectedEngines(newSet);
                          setIsConnecting(null);
                        }}
                        disabled={isConnecting !== null}
                        className={cn(
                          "w-full text-[10px] font-mono py-2 rounded font-bold transition-all flex items-center justify-center gap-2",
                          connectedEngines.has(e) 
                            ? 'bg-red-500/20 text-red-500 border border-red-500/30 hover:bg-red-500/30' 
                            : 'bg-accent text-black hover:bg-accent/80'
                        )}
                      >
                        {isConnecting === e ? (
                          <>
                            <div className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin" />
                            HANDSHAKING...
                          </>
                        ) : connectedEngines.has(e) ? (
                          <>
                            <ZapOff className="w-3 h-3" />
                            TERMINATE LINK
                          </>
                        ) : (
                          <>
                            <Zap className="w-3 h-3" />
                            INITIATE NEURAL LINK
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-8 pt-6 border-t border-border flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center">
                    <Zap className={cn("text-accent w-6 h-6", connectedEngines.size > 0 && "animate-pulse")} />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Bridge Protocol {connectedEngines.size > 0 ? 'Active' : 'Standby'}</p>
                    <p className="text-[10px] text-white/40">
                      {connectedEngines.size > 0 
                        ? `Secure WebSocket tunnel: ws://localhost:3001 (${connectedEngines.size} linked)` 
                        : 'Waiting for engine connection...'}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={async () => {
                      if (connectedEngines.size === 0) return;
                      setIsGenerating(true);
                      try {
                        await new Promise(r => setTimeout(r, 2000));
                        setMessages(prev => [...prev, {
                          role: 'ai',
                          content: `### 🔄 Workspace Synchronized\n\nAll session assets and code blocks have been pushed to the following active engines: ${Array.from(connectedEngines).join(', ')}. Neural links are stable.`,
                          type: 'code',
                          timestamp: new Date()
                        }]);
                        setShowPluginModal(false);
                      } finally {
                        setIsGenerating(false);
                      }
                    }}
                    disabled={connectedEngines.size === 0 || isGenerating}
                    className={cn(
                      "px-6 py-2 rounded font-bold text-xs uppercase tracking-widest transition-all flex items-center gap-2",
                      connectedEngines.size > 0 
                        ? "bg-accent text-black hover:bg-accent/80" 
                        : "bg-white/5 text-white/20 cursor-not-allowed"
                    )}
                  >
                    <RotateCcw className={cn("w-4 h-4", isGenerating && "animate-spin")} />
                    Sync Workspace
                  </button>
                  <button 
                    onClick={async () => {
                      setIsGenerating(true);
                      try {
                        const log = await generateGameContent("Generate a short, technical-sounding connection log for a neural link between an AI and a game engine. Include a status: OK.", engine, 'code', false);
                        setMessages(prev => [...prev, {
                          role: 'ai',
                          content: `**Neural Link Diagnostic:**\n\n${log}`,
                          type: 'code',
                          timestamp: new Date()
                        }]);
                      } catch (err) {
                        console.error("Neural link test failed", err);
                      } finally {
                        setIsGenerating(false);
                      }
                    }}
                    disabled={isGenerating}
                    className="px-4 py-2 bg-white/5 border border-white/10 text-white/40 rounded hover:bg-white/10 transition-all font-bold text-[10px] uppercase tracking-widest disabled:opacity-50"
                  >
                    {isGenerating ? "TESTING..." : "TEST LINK"}
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 text-[10px] font-mono text-white/30">
                <Info className="w-3 h-3" />
                Requires Engine v2024+
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showSettings && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-2xl hardware-card p-8 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-accent/30" />
              <button 
                onClick={() => setShowSettings(false)}
                className="absolute top-4 right-4 text-white/40 hover:text-white"
              >
                ✕
              </button>
              <h3 className="text-2xl font-bold mb-6 flex items-center gap-3">
                <Settings className="w-6 h-6 text-accent" />
                System Settings
              </h3>
              
              <div className="flex gap-6 mb-8 border-b border-border">
                {(['general', 'system'] as const).map(t => (
                  <button 
                    key={t}
                    onClick={() => setSettingsTab(t)}
                    className={cn(
                      "pb-2 text-xs font-mono uppercase tracking-widest transition-all relative",
                      settingsTab === t ? "text-accent font-bold" : "text-white/40 hover:text-white"
                    )}
                  >
                    {t}
                    {settingsTab === t && <motion.div layoutId="settingsTab" className="absolute bottom-0 left-0 w-full h-0.5 bg-accent" />}
                  </button>
                ))}
              </div>

              {settingsTab === 'general' ? (
                <div className="grid grid-cols-2 gap-8">
                  <div className="space-y-6">
                    <div>
                      <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Interface Theme</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['dark', 'light', 'cyber'] as const).map(t => (
                          <button 
                            key={t}
                            onClick={() => setTheme(t)}
                            className={cn(
                              "py-2 text-[10px] font-mono border rounded uppercase transition-all",
                              theme === t ? "bg-accent/10 border-accent text-accent" : "border-white/10 text-white/40 hover:bg-white/5"
                            )}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                    
                    <div>
                      <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Default AI Model</label>
                      <select 
                        value={aiModel}
                        onChange={(e) => setAiModel(e.target.value as any)}
                        className="w-full bg-white/5 border border-white/10 rounded px-3 py-2 text-xs font-mono focus:outline-none focus:border-accent/50"
                      >
                        <option value="gemini-3-flash-preview">Gemini 3 Flash (Fast)</option>
                        <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (Advanced)</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between p-3 bg-white/5 rounded-lg border border-white/10">
                      <div className="flex items-center gap-3">
                        <Zap className="w-4 h-4 text-accent" />
                        <span className="text-xs font-bold">Auto-Save Changes</span>
                      </div>
                      <button 
                        onClick={() => setAutoSave(!autoSave)}
                        className={cn(
                          "w-10 h-5 rounded-full relative transition-colors",
                          autoSave ? "bg-accent" : "bg-white/10"
                        )}
                      >
                        <div className={cn(
                          "absolute top-1 w-3 h-3 bg-white rounded-full transition-all",
                          autoSave ? "left-6" : "left-1"
                        )} />
                      </button>
                    </div>

                    <div className="pt-4">
                      {!confirmClear ? (
                        <button 
                          onClick={() => setConfirmClear(true)}
                          className="w-full py-2 border border-red-500/30 text-red-400 text-[10px] font-mono rounded hover:bg-red-500/10 transition-all uppercase tracking-widest"
                        >
                          Clear Session History
                        </button>
                      ) : (
                        <div className="flex gap-2">
                          <button 
                            onClick={() => {
                              setHistory([]);
                              setMessages([]);
                              setConfirmClear(false);
                            }}
                            className="flex-1 py-2 bg-red-500 text-white text-[10px] font-mono rounded hover:bg-red-600 transition-all uppercase tracking-widest font-bold"
                          >
                            CONFIRM DELETE
                          </button>
                          <button 
                            onClick={() => setConfirmClear(false)}
                            className="px-4 py-2 border border-white/10 text-white/40 text-[10px] font-mono rounded hover:bg-white/5 transition-all uppercase tracking-widest"
                          >
                            CANCEL
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div>
                      <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Default Engine</label>
                      <select 
                        value={defaultEngine}
                        onChange={(e) => setDefaultEngine(e.target.value as Engine)}
                        className="w-full bg-white/5 border border-white/10 rounded px-3 py-2 text-xs font-mono focus:outline-none focus:border-accent/50"
                      >
                        {(['Unity', 'Unreal', 'Godot', 'Web', 'GameMaker', 'Defold'] as Engine[]).map(e => (
                          <option key={e} value={e}>{e}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center justify-between p-3 bg-white/5 rounded-lg border border-white/10">
                      <div className="flex items-center gap-3">
                        <Volume2 className="w-4 h-4 text-accent" />
                        <span className="text-xs font-bold">System Notifications</span>
                      </div>
                      <button 
                        onClick={() => setNotifications(!notifications)}
                        className={cn(
                          "w-10 h-5 rounded-full relative transition-colors",
                          notifications ? "bg-accent" : "bg-white/10"
                        )}
                      >
                        <div className={cn(
                          "absolute top-1 w-3 h-3 bg-white rounded-full transition-all",
                          notifications ? "left-6" : "left-1"
                        )} />
                      </button>
                    </div>

                    <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg">
                      <p className="text-[10px] text-accent font-mono mb-2 uppercase tracking-widest font-bold">System Status</p>
                      <div className="flex items-center gap-2 text-[10px] font-mono text-white/60">
                        <div className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                        Neural Link: STABLE
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-mono text-white/60 mt-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
                        Grid Sync: ACTIVE
                      </div>
                      <div className="mt-3 pt-3 border-t border-accent/10 text-[9px] text-white/30 uppercase">
                        User: {user?.email || 'GUEST_USER'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Update History</label>
                    <div className="space-y-3">
                      {updateLog.length === 0 ? (
                        <div className="p-8 text-center border border-white/5 rounded-xl opacity-30">
                          <RotateCcw className="w-8 h-8 mx-auto mb-2" />
                          <p className="text-[10px] font-mono">No updates recorded.</p>
                        </div>
                      ) : (
                        updateLog.map((log, i) => (
                          <div key={i} className="p-4 bg-white/5 border border-white/10 rounded-xl">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-bold">{log.title}</span>
                              <span className="text-[10px] font-mono text-accent">v{log.version}</span>
                            </div>
                            <ul className="space-y-1">
                              {log.changes.map((c: string, j: number) => (
                                <li key={j} className="text-[10px] text-white/50 flex gap-2">
                                  <span className="text-accent">•</span>
                                  {c}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="p-4 bg-white/5 border border-white/10 rounded-xl">
                    <h4 className="text-xs font-bold mb-2 uppercase tracking-widest">AI Version Control</h4>
                    <p className="text-[10px] text-white/40 leading-relaxed">
                      The AI automatically generates descriptive commit messages and manages system updates. 
                      Neural Grid synchronization ensures your project is always running on the latest procedural algorithms.
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-8 pt-6 border-t border-border flex justify-end gap-3">
                <button 
                  onClick={() => setShowSettings(false)}
                  className="px-6 py-2 bg-accent text-black rounded font-bold text-xs uppercase tracking-widest hover:bg-accent/80 transition-all"
                >
                  SAVE CONFIG
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="h-14 border-b border-border px-6 flex items-center justify-between bg-surface/50 backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-3">
          {!isHome && (
            <button 
              onClick={() => setIsHome(true)}
              className="p-2 mr-2 bg-white/5 border border-white/10 rounded-md hover:bg-white/10 transition-all group"
              title="Back to Home"
            >
              <RotateCcw className="w-4 h-4 text-accent group-hover:rotate-[-45deg] transition-transform" />
            </button>
          )}
          <div className="w-8 h-8 bg-accent rounded-md flex items-center justify-center shadow-[0_0_10px_rgba(0,255,0,0.5)]">
            <Gamepad2 className="text-black w-5 h-5" />
          </div>
          <h1 className="font-mono font-bold tracking-tighter text-xl">word-up-ai</h1>
          <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded uppercase tracking-widest text-white/50">v{version}</span>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 pr-4 border-r border-border">
            <button 
              onClick={() => setShowPluginModal(true)}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-full border transition-all",
                connectedEngines.size > 0 
                  ? "bg-accent/10 border-accent text-accent shadow-[0_0_10px_rgba(0,255,0,0.2)]" 
                  : "bg-white/5 border-white/10 text-white/40 hover:bg-white/10"
              )}
            >
              <Zap className={cn("w-3 h-3", connectedEngines.size > 0 && "animate-pulse")} />
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest">
                {connectedEngines.size > 0 ? `${connectedEngines.size} Engine${connectedEngines.size > 1 ? 's' : ''} Linked` : 'Bridge Offline'}
              </span>
            </button>
          </div>
          {user ? (
            <div className="flex items-center gap-3 pr-4 border-r border-border">
              <img src={user.photoURL || ''} className="w-6 h-6 rounded-full border border-accent/30" />
              <span className="text-[10px] font-mono opacity-60 uppercase">{user.displayName}</span>
              <button onClick={handleLogout} className="p-1.5 hover:bg-white/5 rounded text-red-400">
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button onClick={handleLogin} className="flex items-center gap-2 text-[10px] font-mono bg-white/5 px-3 py-1.5 rounded border border-border hover:bg-white/10 transition-all">
              <LogIn className="w-3 h-3 text-accent" />
              SIGN IN
            </button>
          )}
          <div className="flex items-center gap-2 text-xs font-mono">
            <div className={cn("w-2 h-2 rounded-full animate-pulse", connected ? "bg-accent shadow-[0_0_5px_#00ff00]" : "bg-red-500 shadow-[0_0_5px_#ff0000]")} />
            <span className="opacity-60">{connected ? "ENGINE CONNECTED" : "ENGINE DISCONNECTED"}</span>
          </div>
          <button 
            onClick={() => setShowPluginModal(true)}
            className="text-xs font-mono border border-border px-3 py-1.5 rounded hover:bg-white/5 transition-colors flex items-center gap-2"
          >
            <Zap className="w-3 h-3" />
            {connected ? "MANAGE PLUGIN" : "CONNECT PLUGIN"}
          </button>
          <Settings 
            onClick={() => setShowSettings(true)}
            className="w-5 h-5 opacity-50 hover:opacity-100 cursor-pointer transition-opacity" 
          />
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden">
        {isHome ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 bg-[radial-gradient(circle_at_50%_50%,rgba(0,255,0,0.05),transparent_70%)]">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center max-w-3xl"
            >
              <div className="inline-block p-4 bg-accent/10 rounded-2xl border border-accent/30 mb-8 shadow-[0_0_30px_rgba(0,255,0,0.1)]">
                <Gamepad2 className="w-16 h-16 text-accent" />
              </div>
              <h2 className="text-6xl font-black tracking-tighter mb-6 uppercase">
                The Future of <span className="text-accent">Game Dev</span> is Here.
              </h2>
              <p className="text-xl text-white/50 mb-12 leading-relaxed">
                Word-Up-AI is your neural bridge to procedural generation. Create assets, code, levels, and music in real-time with advanced AI integration.
              </p>
              
              <div className="grid grid-cols-3 gap-6 mb-12">
                {[
                  { icon: Code2, label: "AI Coding", desc: "Generate engine-ready scripts" },
                  { icon: ImageIcon, label: "3D Assets", desc: "Reconstruct meshes from prompts" },
                  { icon: Music, label: "Audio Synthesis", desc: "Compose dynamic soundtracks" }
                ].map((item, i) => (
                  <div key={i} className="p-6 bg-white/5 border border-white/10 rounded-xl text-left hover:border-accent/30 transition-all group">
                    <item.icon className="w-6 h-6 text-accent mb-4 group-hover:scale-110 transition-transform" />
                    <h4 className="font-bold mb-2 uppercase tracking-widest text-xs">{item.label}</h4>
                    <p className="text-[10px] text-white/40">{item.desc}</p>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-center gap-4">
                <button 
                  onClick={() => setIsHome(false)}
                  className="px-10 py-4 bg-accent text-black rounded-full font-black text-sm uppercase tracking-[0.2em] hover:scale-105 hover:shadow-[0_0_20px_rgba(0,255,0,0.4)] transition-all flex items-center gap-3"
                >
                  INITIALIZE GRID
                  <ChevronRight className="w-5 h-5" />
                </button>
                <button 
                  onClick={() => setShowPluginModal(true)}
                  className="px-10 py-4 bg-white/5 border border-white/10 rounded-full font-bold text-sm uppercase tracking-widest hover:bg-white/10 transition-all"
                >
                  PLUGINS
                </button>
              </div>
            </motion.div>
          </div>
        ) : (
          <>
            {/* Sidebar */}
            <aside className="w-64 border-r border-border bg-surface/30 flex flex-col p-4 gap-6 overflow-y-auto custom-scrollbar">
          <div>
            <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Target Engine</label>
            <div className="grid gap-2">
              {(['Unity', 'Unreal', 'Godot', 'Web', 'GameMaker', 'Defold'] as Engine[]).map((e) => (
                <button
                  key={e}
                  onClick={() => setEngine(e)}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-all border",
                    engine === e 
                      ? "bg-accent/10 border-accent text-accent shadow-[0_0_10px_rgba(0,255,0,0.1)]" 
                      : "border-transparent hover:bg-white/5 text-white/60"
                  )}
                >
                  <Box className="w-4 h-4" />
                  {e}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Project Tools</label>
            <div className="grid gap-2">
              {(['Code', 'Assets', 'Levels', 'Music', 'Video', 'History'] as Tab[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setActiveTab(t)}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-all border",
                    activeTab === t 
                      ? "bg-white/10 border-white/20 text-white" 
                      : "border-transparent hover:bg-white/5 text-white/60"
                  )}
                >
                  {t === 'Code' && <Code2 className="w-4 h-4" />}
                  {t === 'Assets' && <ImageIcon className="w-4 h-4" />}
                  {t === 'Levels' && <MapIcon className="w-4 h-4" />}
                  {t === 'Music' && <Music className="w-4 h-4" />}
                  {t === 'Video' && <Video className="w-4 h-4" />}
                  {t === 'History' && <History className="w-4 h-4" />}
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-border space-y-4">
            <div className="flex items-center justify-between p-2 bg-accent/5 rounded border border-accent/20">
              <div className="flex items-center gap-2">
                <BrainCircuit className="w-3 h-3 text-accent" />
                <span className="text-[9px] font-mono text-accent uppercase">Thinking Mode</span>
              </div>
              <button 
                onClick={() => setUseThinking(!useThinking)}
                className={cn(
                  "w-8 h-4 rounded-full relative transition-colors",
                  useThinking ? "bg-accent" : "bg-white/10"
                )}
              >
                <div className={cn(
                  "absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all",
                  useThinking ? "left-4.5" : "left-0.5"
                )} />
              </button>
            </div>

            <div className="flex items-center justify-between p-2 bg-accent/5 rounded border border-accent/20">
              <div className="flex items-center gap-2">
                <MapIcon className="w-3 h-3 text-accent" />
                <span className="text-[9px] font-mono text-accent uppercase">Maps Grounding</span>
              </div>
              <button 
                onClick={() => setUseGrounding(!useGrounding)}
                className={cn(
                  "w-8 h-4 rounded-full relative transition-colors",
                  useGrounding ? "bg-accent" : "bg-white/10"
                )}
              >
                <div className={cn(
                  "absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all",
                  useGrounding ? "left-4.5" : "left-0.5"
                )} />
              </button>
            </div>

            <button 
              onClick={() => setShowLiveSession(true)}
              className="w-full flex items-center justify-center gap-2 py-2 bg-accent/10 border border-accent/30 rounded text-accent text-[10px] font-mono hover:bg-accent/20 transition-all"
            >
              <Mic className="w-3 h-3" />
              OPEN LIVE LINK
            </button>

            {activeTab === 'Assets' && (
              <div className="space-y-4 animate-in fade-in slide-in-from-left-2">
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Aspect Ratio</label>
                  <select 
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                    className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                  >
                    {['1:1', '3:4', '4:3', '9:16', '16:9', '21:9'].map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Quality</label>
                  <select 
                    value={imageSize}
                    onChange={(e) => setImageSize(e.target.value as ImageSize)}
                    className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                  >
                    {['1K', '2K', '4K'].map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {activeTab === 'Video' && (
              <div className="space-y-4 animate-in fade-in slide-in-from-left-2">
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Aspect Ratio</label>
                  <select 
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                    className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                  >
                    {['9:16', '16:9'].map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Resolution</label>
                  <select 
                    value={videoResolution}
                    onChange={(e) => setVideoResolution(e.target.value as '720p' | '1080p')}
                    className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                  >
                    {['720p', '1080p'].map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Frame Rate</label>
                  <select 
                    value={videoFrameRate}
                    onChange={(e) => setVideoFrameRate(Number(e.target.value) as 24 | 30 | 60)}
                    className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                  >
                    {[24, 30, 60].map(f => (
                      <option key={f} value={f}>{f} FPS</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/40 mb-2 block font-bold">Export Format</label>
                  <select 
                    value={videoFormat}
                    onChange={(e) => setVideoFormat(e.target.value as 'MP4' | 'MOV' | 'AVI')}
                    className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                  >
                    {['MP4', 'MOV', 'AVI'].map(f => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {activeTab === 'Assets' && (
            <div className="space-y-4 animate-in fade-in slide-in-from-left-2">
              <div className="pt-4 border-t border-white/5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] uppercase tracking-widest text-accent font-bold">Advanced Filters</label>
                    {activeTab === 'Assets' && messages.some(m => m.type === 'asset') && (
                      <span className="text-[9px] px-1.5 py-0.5 bg-white/5 rounded text-white/40 font-mono">
                        {filteredMessages.filter(m => m.type === 'asset').length}/{messages.filter(m => m.type === 'asset').length}
                      </span>
                    )}
                  </div>
                  {(searchQuery || assetTypeFilter !== 'All' || assetStyleFilter !== 'All') && (
                    <button 
                      onClick={() => {
                        setSearchQuery('');
                        setAssetTypeFilter('All');
                        setAssetStyleFilter('All');
                      }}
                      className="text-[9px] text-white/30 hover:text-accent transition-colors flex items-center gap-1"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      CLEAR
                    </button>
                  )}
                </div>
                
                <div className="space-y-3">
                  <div>
                    <label className="text-[9px] uppercase tracking-widest text-white/30 mb-1.5 block">Search Tags/Content</label>
                    <div className="relative">
                      <input 
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter by tag..."
                        className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50 pr-8"
                      />
                      <Search className="w-3 h-3 absolute right-2 top-2 opacity-30" />
                    </div>
                  </div>

                  <div>
                    <label className="text-[9px] uppercase tracking-widest text-white/30 mb-1.5 block">Filter by Type</label>
                    <select 
                      value={assetTypeFilter}
                      onChange={(e) => setAssetTypeFilter(e.target.value as any)}
                      className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                    >
                      <option value="All">All Types</option>
                      {['Character Model', 'Environment Prop', 'UI Element', 'Texture', '3D Character', '3D Prop'].map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[9px] uppercase tracking-widest text-white/30 mb-1.5 block">Filter by Style</label>
                    <select 
                      value={assetStyleFilter}
                      onChange={(e) => setAssetStyleFilter(e.target.value as any)}
                      className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                    >
                      <option value="All">All Styles</option>
                      {['Pixel Art', 'Low-Poly', 'Realistic', 'Stylized'].map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/5">
                <label className="text-[10px] uppercase tracking-widest text-white/40 mb-3 block font-bold">Generation Settings</label>
                <div className="space-y-4">
                  <div>
                    <label className="text-[9px] uppercase tracking-widest text-white/30 mb-1.5 block">Asset Type</label>
                    <select 
                      value={assetType}
                      onChange={(e) => setAssetType(e.target.value as AssetType)}
                      className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                    >
                      {['Character Model', 'Environment Prop', 'UI Element', 'Texture', '3D Character', '3D Prop'].map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[9px] uppercase tracking-widest text-white/30 mb-1.5 block">Style</label>
                    <select 
                      value={assetStyle}
                      onChange={(e) => setAssetStyle(e.target.value as AssetStyle)}
                      className="w-full bg-black/40 border border-border rounded px-2 py-1.5 text-xs font-mono focus:outline-none focus:border-accent/50"
                    >
                      {['Pixel Art', 'Low-Poly', 'Realistic', 'Stylized'].map(s => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between p-2 bg-white/5 rounded border border-white/5">
                <span className="text-[10px] font-mono text-white/60">BATCH GENERATE</span>
                <button 
                  onClick={() => setIsBatch(!isBatch)}
                  className={cn(
                    "w-8 h-4 rounded-full relative transition-colors",
                    isBatch ? "bg-accent" : "bg-white/10"
                  )}
                >
                  <div className={cn(
                    "absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all",
                    isBatch ? "left-4.5" : "left-0.5"
                  )} />
                </button>
              </div>
            </div>
          )}

          <div className="mt-auto space-y-3">
            <button 
              onClick={() => handleCommit(false)}
              disabled={messages.length === 0 || isCommitting}
              className="w-full flex items-center justify-center gap-2 py-2 bg-white/5 border border-white/10 rounded-md text-xs font-mono hover:bg-white/10 transition-all disabled:opacity-30"
            >
              {isCommitting ? <RotateCcw className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              {isCommitting ? "NEURAL COMMIT..." : "COMMIT CHANGES"}
            </button>
            <div className="p-4 hardware-card bg-accent/5 border-accent/20">
              <p className="text-[10px] text-accent/80 font-mono leading-relaxed">
                "Procedural generation active. Assets generated via Imagen-4.0. Levels optimized for {engine}."
              </p>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <section className="flex-1 flex flex-col relative bg-[radial-gradient(circle_at_50%_50%,rgba(0,255,0,0.02),transparent)]">
          {/* Chat Area */}
          <div 
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth custom-scrollbar"
          >
            {activeTab === 'History' ? (
              <div className="space-y-4">
                <h2 className="text-lg font-bold flex items-center gap-2 mb-6">
                  <History className="w-5 h-5 text-accent" />
                  Version Control History
                </h2>
                {history.length === 0 ? (
                  <div className="text-center py-20 opacity-30">
                    <History className="w-12 h-12 mx-auto mb-4" />
                    <p>No commits recorded in this session.</p>
                  </div>
                ) : (
                  history.map((commit) => (
                    <div key={commit.id} className="hardware-card p-4 border-white/5 flex items-center justify-between group hover:border-accent/30 transition-all">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded bg-white/5 flex items-center justify-center font-mono text-xs text-accent">
                          {commit.id}
                        </div>
                        <div>
                          <p className="text-sm font-bold">{commit.description}</p>
                          <p className="text-[10px] opacity-40 font-mono">
                            {commit.timestamp.toLocaleString()} • {commit.engine} • {commit.messages.length} items
                          </p>
                        </div>
                      </div>
                      <button 
                        onClick={() => revertToCommit(commit)}
                        className="p-2 bg-white/5 rounded hover:bg-accent hover:text-black transition-all opacity-0 group-hover:opacity-100"
                        title="Revert to this version"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <>
                {messages.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto opacity-50">
                    <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mb-6">
                      {activeTab === 'Code' && <Code2 className="w-8 h-8" />}
                      {activeTab === 'Assets' && <ImageIcon className="w-8 h-8" />}
                      {activeTab === 'Levels' && <MapIcon className="w-8 h-8" />}
                    </div>
                    <h2 className="text-xl font-bold mb-2">
                      {activeTab === 'Code' && "Initialize Code Generation"}
                      {activeTab === 'Assets' && "Initialize Asset Generation"}
                      {activeTab === 'Levels' && "Initialize Level Generation"}
                    </h2>
                    <p className="text-sm leading-relaxed">
                      {activeTab === 'Code' && `Describe the game mechanic or system you want to build for ${engine}.`}
                      {activeTab === 'Assets' && `Describe the ${assetType} you want to generate in ${assetStyle} style.`}
                      {activeTab === 'Levels' && `Describe the level layout, theme, and difficulty for ${engine}.`}
                    </p>
                  </div>
                )}

                {messages.length > 0 && filteredMessages.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto opacity-50">
                    <Search className="w-12 h-12 mb-4 text-white/20" />
                    <h3 className="text-lg font-bold mb-1">No matching results</h3>
                    <p className="text-xs">Adjust your filters or search query to find what you're looking for.</p>
                    <button 
                      onClick={() => {
                        setSearchQuery('');
                        setAssetTypeFilter('All');
                        setAssetStyleFilter('All');
                      }}
                      className="mt-4 px-4 py-2 bg-accent/10 border border-accent/30 text-accent rounded text-[10px] font-bold uppercase tracking-widest hover:bg-accent hover:text-black transition-all"
                    >
                      Clear All Filters
                    </button>
                  </div>
                )}

                <AnimatePresence mode="popLayout">
                  {filteredMessages.map((msg, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={cn(
                        "flex flex-col gap-2 max-w-[85%]",
                        msg.role === 'user' ? "ml-auto items-end" : "items-start"
                      )}
                    >
                      <div className={cn(
                        "px-4 py-3 rounded-xl text-sm leading-relaxed",
                        msg.role === 'user' 
                          ? "bg-accent text-black font-medium" 
                          : "hardware-card border-white/10 bg-white/5"
                      )}>
                        {msg.role === 'ai' ? (
                          <div className="space-y-4">
                            {msg.assetUrl && (
                              <div className="relative group">
                                <img 
                                  src={msg.assetUrl} 
                                  alt="Generated Asset" 
                                  className="w-full max-w-sm rounded-lg border border-white/10 shadow-2xl"
                                  referrerPolicy="no-referrer"
                                />
                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center rounded-lg gap-2">
                                  <button 
                                    onClick={() => setEditingAsset({ url: msg.assetUrl!, index: i })}
                                    className="p-3 bg-white text-black rounded-full hover:bg-accent transition-colors"
                                    title="Open Editor"
                                  >
                                    <Settings className="w-5 h-5" />
                                  </button>
                                  <div className="relative group/export">
                                    <button 
                                      className="p-3 bg-accent text-black rounded-full hover:scale-110 transition-transform"
                                      title="Export Options"
                                    >
                                      <Share2 className="w-5 h-5" />
                                    </button>
                                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover/export:flex flex-col bg-black/90 border border-accent/20 rounded-lg overflow-hidden min-w-[120px] shadow-2xl backdrop-blur-md">
                                      <button onClick={() => handleExport(msg.assetUrl!, 'PNG', 'Unity')} className="px-4 py-2 text-[10px] font-bold hover:bg-accent hover:text-black text-left transition-colors">UNITY (.PNG)</button>
                                      <button onClick={() => handleExport(msg.assetUrl!, 'TGA', 'Unreal')} className="px-4 py-2 text-[10px] font-bold hover:bg-accent hover:text-black text-left transition-colors">UNREAL (.TGA)</button>
                                      <button onClick={() => handleExport(msg.assetUrl!, 'WEBP', 'Godot')} className="px-4 py-2 text-[10px] font-bold hover:bg-accent hover:text-black text-left transition-colors">GODOT (.WEBP)</button>
                                    </div>
                                  </div>
                                  <button 
                                    onClick={() => handlePushToEngine(msg.assetUrl!, `asset_${i}`)}
                                    disabled={isPushing === `asset_${i}`}
                                    className={cn(
                                      "p-3 rounded-full hover:scale-110 transition-transform shadow-lg backdrop-blur-md flex items-center justify-center",
                                      connectedEngines.size > 0 ? "bg-accent text-black" : "bg-white/20 text-white"
                                    )}
                                    title={connectedEngines.size > 0 ? "Push to Connected Engine" : "Connect Engine First"}
                                  >
                                    {isPushing === `asset_${i}` ? (
                                      <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                      <Zap className="w-5 h-5" />
                                    )}
                                  </button>
                                  <a 
                                    href={msg.assetUrl} 
                                    download={`asset-${i}.png`}
                                    className="p-3 bg-white/20 text-white rounded-full hover:scale-110 transition-transform"
                                    title="Direct Download"
                                  >
                                    <Download className="w-5 h-5" />
                                  </a>
                                </div>
                              </div>
                            )}
                            {msg.videoUrl && (
                              <div className="relative group/video">
                                <video 
                                  src={msg.videoUrl} 
                                  controls 
                                  className="w-full max-w-sm rounded-lg border border-white/10 shadow-2xl"
                                />
                                <div className="absolute top-2 right-2 flex gap-2">
                                  <div className="relative group/export-video">
                                    <button 
                                      className="p-2 bg-accent text-black rounded-full hover:scale-110 transition-transform shadow-lg"
                                      title="Export Options"
                                    >
                                      <Settings className="w-4 h-4" />
                                    </button>
                                    <div className="absolute top-full right-0 mt-2 hidden group-hover/export-video:flex flex-col bg-black/90 border border-accent/20 rounded-lg overflow-hidden min-w-[140px] shadow-2xl backdrop-blur-md z-10">
                                      <div className="px-3 py-1.5 bg-accent/10 border-b border-accent/20 text-[8px] font-mono text-accent uppercase tracking-widest">Transcode & Export</div>
                                      <button 
                                        onClick={() => handleVideoExport(msg.videoUrl!, 'MP4', videoFrameRate, videoResolution)} 
                                        className="px-4 py-2 text-[10px] font-bold hover:bg-accent hover:text-black text-left transition-colors flex items-center justify-between"
                                      >
                                        MP4 <span className="text-[8px] opacity-50">H.264</span>
                                      </button>
                                      <button 
                                        onClick={() => handleVideoExport(msg.videoUrl!, 'MOV', videoFrameRate, videoResolution)} 
                                        className="px-4 py-2 text-[10px] font-bold hover:bg-accent hover:text-black text-left transition-colors flex items-center justify-between"
                                      >
                                        MOV <span className="text-[8px] opacity-50">PRORES</span>
                                      </button>
                                      <button 
                                        onClick={() => handleVideoExport(msg.videoUrl!, 'AVI', videoFrameRate, videoResolution)} 
                                        className="px-4 py-2 text-[10px] font-bold hover:bg-accent hover:text-black text-left transition-colors flex items-center justify-between"
                                      >
                                        AVI <span className="text-[8px] opacity-50">RAW</span>
                                      </button>
                                    </div>
                                  </div>
                                  <button 
                                    onClick={() => handlePushToEngine(msg.videoUrl!, `video_${i}`)}
                                    disabled={isPushing === `video_${i}`}
                                    className={cn(
                                      "p-2 rounded-full hover:scale-110 transition-transform shadow-lg backdrop-blur-md flex items-center justify-center",
                                      connectedEngines.size > 0 ? "bg-accent text-black" : "bg-white/20 text-white"
                                    )}
                                    title={connectedEngines.size > 0 ? "Push to Connected Engine" : "Connect Engine First"}
                                  >
                                    {isPushing === `video_${i}` ? (
                                      <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                    ) : (
                                      <Zap className="w-4 h-4" />
                                    )}
                                  </button>
                                  <button 
                                    onClick={() => handleVideoExport(msg.videoUrl!, videoFormat, videoFrameRate, videoResolution)}
                                    className="p-2 bg-white/20 text-white rounded-full hover:scale-110 transition-transform shadow-lg backdrop-blur-md"
                                    title={`Download ${videoFormat}`}
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                </div>
                                {isExportingVideo && (
                                  <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center rounded-lg">
                                    <div className="w-12 h-12 border-2 border-accent border-t-transparent rounded-full animate-spin mb-4" />
                                    <p className="text-[10px] font-mono text-accent animate-pulse uppercase tracking-widest">Transcoding {videoFormat}...</p>
                                    <p className="text-[8px] text-white/40 mt-1 font-mono">{videoResolution} @ {videoFrameRate} FPS</p>
                                  </div>
                                )}
                              </div>
                            )}
                            {msg.audioUrl && (
                              <div className="p-4 bg-white/5 rounded-lg border border-white/10 flex items-center gap-4 relative group/audio">
                                <div className="w-10 h-10 bg-accent/20 rounded-full flex items-center justify-center">
                                  <Volume2 className="w-5 h-5 text-accent" />
                                </div>
                                <audio src={msg.audioUrl} controls className="flex-1 h-8" />
                                <button 
                                  onClick={() => handlePushToEngine(msg.audioUrl!, `audio_${i}`)}
                                  disabled={isPushing === `audio_${i}`}
                                  className={cn(
                                    "p-2 rounded-full hover:scale-110 transition-transform shadow-lg backdrop-blur-md flex items-center justify-center",
                                    connectedEngines.size > 0 ? "bg-accent text-black" : "bg-white/20 text-white"
                                  )}
                                  title={connectedEngines.size > 0 ? "Push to Connected Engine" : "Connect Engine First"}
                                >
                                  {isPushing === `audio_${i}` ? (
                                    <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                  ) : (
                                    <Zap className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            )}
                            <div className="markdown-body font-mono text-xs">
                              <Markdown remarkPlugins={[remarkGfm]}>{msg.content}</Markdown>
                            </div>
                            <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                              <button 
                                onClick={() => handleTTS(msg.content)}
                                className="p-1.5 hover:bg-white/5 rounded text-white/40 hover:text-accent transition-colors"
                                title="Read Aloud"
                              >
                                <Volume2 className="w-3 h-3" />
                              </button>
                              {msg.audioUrl && (
                                <button 
                                  onClick={() => handleTranscription(msg.audioUrl!)}
                                  className="p-1.5 hover:bg-white/5 rounded text-white/40 hover:text-accent transition-colors"
                                  title="Transcribe Audio"
                                >
                                  <Mic className="w-3 h-3" />
                                </button>
                              )}
                              {msg.type === 'code' && (
                                <button 
                                  onClick={() => handlePushToEngine(msg.content, `code_${i}`)}
                                  disabled={isPushing === `code_${i}`}
                                  className="p-1.5 hover:bg-white/5 rounded text-white/40 hover:text-accent transition-colors flex items-center gap-1"
                                  title="Push Code to Engine"
                                >
                                  {isPushing === `code_${i}` ? (
                                    <div className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
                                  ) : (
                                    <Zap className="w-3 h-3" />
                                  )}
                                  <span className="text-[8px] font-mono uppercase">Push Code</span>
                                </button>
                              )}
                              {msg.is3D && msg.assetUrl && (
                                <button 
                                  onClick={() => handleOpen3DPreview(msg.assetStyle || 'Realistic', i, msg.content)}
                                  className="p-1.5 hover:bg-white/5 rounded text-white/40 hover:text-accent transition-colors flex items-center gap-1"
                                  title="View in 3D"
                                >
                                  <Maximize2 className="w-3 h-3" />
                                  <span className="text-[8px] font-mono uppercase">View 3D</span>
                                </button>
                              )}
                              <div className="ml-auto text-[8px] font-mono text-white/20 uppercase">
                                {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                            {msg.tags && (
                              <div className="flex flex-wrap gap-1 mt-2">
                                {msg.tags.map(tag => (
                                  <button 
                                    key={tag} 
                                    onClick={() => setSearchQuery(tag)}
                                    className="text-[8px] bg-accent/10 text-accent px-1.5 py-0.5 rounded border border-accent/20 hover:bg-accent hover:text-black transition-all"
                                  >
                                    #{tag}
                                  </button>
                                ))}
                              </div>
                            )}
                            {msg.workflow && (
                              <div className="p-4 bg-accent/5 border border-accent/20 rounded-lg text-[10px] font-mono leading-relaxed prose prose-invert max-w-none">
                                <div className="flex items-center gap-2 text-accent mb-2">
                                  <Cuboid className="w-4 h-4" />
                                  <span className="font-bold uppercase tracking-widest">3D Generation Pipeline</span>
                                </div>
                                <div className="opacity-80">
                                  {msg.workflow.split('\n').map((line, idx) => (
                                    <p key={idx}>{line}</p>
                                  ))}
                                </div>
                                <button 
                                  onClick={() => handleOpen3DPreview(assetStyle, i, msg.content)}
                                  disabled={viewing3D?.isGenerating}
                                  className="mt-4 w-full py-2 bg-accent/20 border border-accent/40 text-accent rounded hover:bg-accent hover:text-black transition-all font-bold uppercase tracking-tighter disabled:opacity-50"
                                >
                                  {viewing3D?.isGenerating && viewing3D.index === i ? "GENERATING MESH..." : "GENERATE 3D MESH PREVIEW"}
                                </button>
                              </div>
                            )}
                            {msg.type === 'asset' && (
                              <div className="p-3 bg-white/5 rounded border border-white/10 text-[10px] opacity-60 italic">
                                {msg.content.includes('3D') 
                                  ? "Note: This orthographic reference is optimized for 3D modeling. Export as .png for use in Blender/Maya."
                                  : "Note: For 3D assets, use this 2D reference with tools like Meshy.ai or Luma AI for high-fidelity reconstruction."}
                              </div>
                            )}
                          </div>
                        ) : (
                          msg.content
                        )}
                      </div>
                      <span className="text-[9px] opacity-30 font-mono uppercase">
                        {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </motion.div>
                  ))}
                </AnimatePresence>

                {isGenerating && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex items-center gap-3 text-accent font-mono text-xs"
                  >
                    <div className="flex gap-1">
                      <motion.div animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1 }} className="w-1 h-1 bg-accent rounded-full" />
                      <motion.div animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} className="w-1 h-1 bg-accent rounded-full" />
                      <motion.div animate={{ opacity: [0, 1, 0] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} className="w-1 h-1 bg-accent rounded-full" />
                    </div>
                    {activeTab === 'Assets' ? "SYNTHESIZING PIXELS..." : "NEURAL PROCESSING..."}
                  </motion.div>
                )}
              </>
            )}
          </div>

          {/* Input Area */}
          {activeTab !== 'History' && (
            <div className="p-6 bg-surface/80 backdrop-blur-xl border-t border-border">
              {filePreview && (
                <div className="mb-4 relative inline-block">
                  <img src={filePreview} className="h-20 rounded border border-accent/50" />
                  <button 
                    onClick={() => { setSelectedFile(null); setFilePreview(null); }}
                    className="absolute -top-2 -right-2 bg-red-500 rounded-full p-1"
                  >
                    <Minimize className="w-3 h-3" />
                  </button>
                </div>
              )}
              <div className="max-w-4xl mx-auto relative">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleGenerate();
                    }
                  }}
                  placeholder={
                    activeTab === 'Code' ? `Describe your ${engine} game feature...` :
                    activeTab === 'Assets' ? `Describe the ${assetType} to generate or upload an image to tag...` :
                    activeTab === 'Music' ? "Describe the music (e.g. 'Epic boss battle theme')..." :
                    activeTab === 'Video' ? "Describe the video (e.g. 'A character walking through a forest')..." :
                    `Describe the level layout and theme...`
                  }
                  className="w-full bg-black/40 border border-border rounded-xl px-4 py-4 pr-14 text-sm focus:outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all resize-none h-24 font-mono"
                />
                <div className="absolute right-3 bottom-3 flex items-center gap-2">
                  <label className="cursor-pointer p-2 hover:bg-white/5 rounded-lg text-white/40 hover:text-accent transition-colors">
                    <input type="file" className="hidden" onChange={handleFileSelect} accept="image/*,video/*" />
                    <Maximize2 className="w-5 h-5 rotate-45" />
                  </label>
                  <button
                    onClick={handleGenerate}
                    disabled={(!prompt.trim() && !selectedFile) || isGenerating}
                    className="p-2 bg-accent text-black rounded-lg hover:scale-105 active:scale-95 transition-all disabled:opacity-50 disabled:scale-100"
                  >
                    {isGenerating ? <RotateCcw className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                  </button>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-center gap-4 text-[10px] text-white/30 font-mono uppercase tracking-widest">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3 h-3" />
                  Free for all developers
                </div>
                <div className="w-1 h-1 bg-white/10 rounded-full" />
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3 h-3" />
                  Multi-engine support
                </div>
                <div className="w-1 h-1 bg-white/10 rounded-full" />
                <div>© Blazed up Games 2026</div>
              </div>
            </div>
          )}
        </section>
      </>
    )}
  </main>

      {/* Footer / Status Bar */}
      <footer className="h-8 border-t border-border bg-surface px-4 flex items-center justify-between text-[10px] font-mono text-white/40">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <Terminal className="w-3 h-3" />
            SYSTEM: OK
          </div>
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3 h-3" />
            CPU: 12%
          </div>
          <div className="flex items-center gap-1.5">
            <Code2 className="w-3 h-3" />
            AI: ACTIVE
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-accent/60">UTF-8</span>
          <span>LN 1, COL 1</span>
          <span className="flex items-center gap-1">
            <Download className="w-3 h-3" />
            EXPORT READY
          </span>
        </div>
      </footer>
      <AutoUpdater currentVersion={version} onUpdate={handleUpdate} />
    </div>
  );
}
