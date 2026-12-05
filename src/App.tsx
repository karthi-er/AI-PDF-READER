import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, Citation, DocumentRecord } from './rag/types';
import { TopBar, type ActiveTab } from './components/TopBar';
import { DocumentSidebar, type RagSettings } from './components/DocumentSidebar';
import { ChatWorkspace } from './components/ChatWorkspace';
import {
  EvidenceInspector,
  type InspectedChunk,
} from './components/EvidenceInspector';
import { EvaluationSuiteView } from './components/EvaluationSuiteView';
import { EngineeringBlueprintView } from './components/EngineeringBlueprintView';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [isQuerying, setIsQuerying] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  const [inspectorMode, setInspectorMode] = useState<'citations' | 'chunks'>('citations');
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [activeCitationIndex, setActiveCitationIndex] = useState<number | null>(null);

  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);
  const [inspectedChunks, setInspectedChunks] = useState<InspectedChunk[]>([]);
  const [isLoadingChunks, setIsLoadingChunks] = useState(false);

  const [settings, setSettings] = useState<RagSettings>({
    model: 'gemini-3.1-flash-lite',
    topK: 5,
    minSimilarity: 0.30,
  });

  const globalUploadRef = useRef<HTMLInputElement>(null);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [docsRes, chatRes] = await Promise.all([
        fetch('/api/documents'),
        fetch('/api/chat'),
      ]);

      if (docsRes.ok) {
        const docsData = (await docsRes.json()) as { documents: DocumentRecord[] };
        setDocuments(docsData.documents);
        setSelectedDocIds(docsData.documents.map((d) => d.id));
      }

      if (chatRes.ok) {
        const chatData = (await chatRes.json()) as { messages: ChatMessage[] };
        setMessages(chatData.messages);
        const lastAssistant = [...chatData.messages]
          .reverse()
          .find((m) => m.role === 'assistant');
        if (lastAssistant) {
          setActiveMessageId(lastAssistant.id);
          setActiveCitationIndex(lastAssistant.citations?.[0]?.index ?? null);
        }
      }
    } catch (err) {
      console.error('Failed to initialize workspace:', err);
    } finally {
      setIsInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleUploadFile = async (file: File) => {
    setUploadError(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Invalid file format. Please upload a .pdf document.');
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to index PDF document.');
      }

      const uploaded = data.document as DocumentRecord;
      setDocuments((prev) => [uploaded, ...prev]);
      setSelectedDocIds((prev) => [...prev, uploaded.id]);
      setActiveTab('workspace');
      await handleInspectDoc(uploaded.id);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'PDF upload and indexing failed.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleInspectDoc = async (docId: string) => {
    setInspectedDocId(docId);
    setInspectorMode('chunks');
    setIsLoadingChunks(true);
    try {
      const res = await fetch(`/api/documents/${docId}/chunks`);
      if (res.ok) {
        const data = (await res.json()) as { chunks: InspectedChunk[] };
        setInspectedChunks(data.chunks);
      }
    } catch (err) {
      console.error('Failed to inspect chunks:', err);
    } finally {
      setIsLoadingChunks(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      const res = await fetch(`/api/documents/${docId}`, { method: 'DELETE' });
      if (!res.ok) return;

      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSelectedDocIds((prev) => prev.filter((id) => id !== docId));
      if (inspectedDocId === docId) {
        setInspectedDocId(null);
        setInspectedChunks([]);
      }
    } catch (err) {
      console.error('Failed to delete document:', err);
    }
  };

  const handleToggleDocScope = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleSubmitQuestion = async (question: string) => {
    setQueryError(null);
    setIsQuerying(true);

    try {
      const res = await fetch('/api/chat/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          scopedDocumentIds: selectedDocIds,
          topK: settings.topK,
          minSimilarity: settings.minSimilarity,
          model: settings.model,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to answer question.');
      }

      const { userMessage, assistantMessage } = data as {
        userMessage: ChatMessage;
        assistantMessage: ChatMessage;
      };

      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      setActiveMessageId(assistantMessage.id);
      setActiveCitationIndex(assistantMessage.citations?.[0]?.index ?? null);
      setInspectorMode('citations');
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : 'Unable to complete RAG query.'
      );
    } finally {
      setIsQuerying(false);
    }
  };

  const handleClearChat = async () => {
    try {
      await fetch('/api/chat', { method: 'DELETE' });
      setMessages([]);
      setActiveMessageId(null);
      setActiveCitationIndex(null);
      setQueryError(null);
    } catch (err) {
      console.error('Failed to clear chat:', err);
    }
  };

  const handleSelectCitation = (messageId: string, citation: Citation) => {
    setActiveMessageId(messageId);
    setActiveCitationIndex(citation.index);
    setInspectorMode('citations');
  };

  const handleSelectMessage = (messageId: string) => {
    const found = messages.find((m) => m.id === messageId);
    setActiveMessageId(messageId);
    setActiveCitationIndex(found?.citations?.[0]?.index ?? null);
    setInspectorMode('citations');
  };

  const activeMessage =
    messages.find((m) => m.id === activeMessageId) ?? null;
  const inspectedDoc =
    documents.find((d) => d.id === inspectedDocId) ?? null;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Hidden global file input triggered by TopBar primary CTA */}
      <input
        ref={globalUploadRef}
        type="file"
        accept=".pdf,application/pdf"
        aria-hidden="true"
        tabIndex={-1}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            handleUploadFile(file);
            e.target.value = '';
          }
        }}
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onTriggerUpload={() => globalUploadRef.current?.click()}
        isUploading={isUploading}
      />

      {isInitialLoading ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="text-center space-y-2">
            <p className="font-display text-sm font-semibold text-slate-800">
              Loading indexed PDF knowledge base...
            </p>
            <p className="text-xs text-slate-500">
              Preparing vector store and conversation history
            </p>
          </div>
        </div>
      ) : activeTab === 'workspace' ? (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 lg:overflow-hidden">
          <DocumentSidebar
            documents={documents}
            selectedDocIds={selectedDocIds}
            inspectedDocId={inspectedDocId}
            onToggleDocScope={handleToggleDocScope}
            onSelectAllDocs={() => setSelectedDocIds(documents.map((d) => d.id))}
            onClearDocScope={() => setSelectedDocIds([])}
            onInspectDoc={handleInspectDoc}
            onDeleteDoc={handleDeleteDoc}
            onUploadFile={handleUploadFile}
            isUploading={isUploading}
            uploadError={uploadError}
            settings={settings}
            onChangeSettings={setSettings}
          />

          <ChatWorkspace
            messages={messages}
            scopedCount={selectedDocIds.length}
            totalDocCount={documents.length}
            isQuerying={isQuerying}
            queryError={queryError}
            activeMessageId={activeMessageId}
            activeCitationIndex={activeCitationIndex}
            onSubmitQuestion={handleSubmitQuestion}
            onClearChat={handleClearChat}
            onSelectCitation={handleSelectCitation}
            onSelectMessage={handleSelectMessage}
          />

          <EvidenceInspector
            mode={inspectorMode}
            onChangeMode={setInspectorMode}
            activeMessage={activeMessage}
            activeCitationIndex={activeCitationIndex}
            onSelectCitationIndex={setActiveCitationIndex}
            inspectedDoc={inspectedDoc}
            inspectedChunks={inspectedChunks}
            isLoadingChunks={isLoadingChunks}
          />
        </div>
      ) : activeTab === 'evaluation' ? (
        <EvaluationSuiteView model={settings.model} />
      ) : (
        <EngineeringBlueprintView />
      )}
    </div>
  );
}
