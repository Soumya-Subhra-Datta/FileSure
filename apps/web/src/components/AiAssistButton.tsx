import { Loader2, Sparkles } from 'lucide-react';
import type { Ref } from 'react';

interface AiAssistButtonProps {
  onClick: () => void;
  loading: boolean;
  className?: string;
  buttonRef?: Ref<HTMLButtonElement>;
}

/**
 * Secondary, user-triggered action. It is only rendered when the API reports
 * that the optional AI assistant is enabled. It never fires while typing.
 */
export function AiAssistButton({ onClick, loading, className = '', buttonRef }: AiAssistButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={loading}
      aria-busy={loading || undefined}
      className={`btn-ai shadow-sm ${className}`}
    >
      {loading ? (
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
      ) : (
        <Sparkles aria-hidden="true" className="h-4 w-4 text-ai-accent" />
      )}
      {loading ? 'Finding better search ideas…' : 'Improve my search with AI'}
    </button>
  );
}
