import { useEffect, useRef, useState } from 'react';
import { getLogger } from 'utilities/src/logger/logger';
import { useEvent } from 'utilities/src/react/hooks';
import { ONE_SECOND_MS } from 'utilities/src/time/time';
/**
 * Hook to debounce button clicks and prevent multiple submissions
 *
 * @param callback The function to execute when button is clicked
 * @param debounceTimeMs Time in milliseconds to wait before allowing another click
 *
 * @returns [debouncedCallback, isDebouncing] - The debounced callback and a boolean indicating if debouncing is active
 */
export function useDebouncedCallback(callback, debounceTimeMs = ONE_SECOND_MS) {
    const isDebouncingRef = useRef(false);
    const [isDebouncing, setIsDebouncing] = useState(false);
    const timeoutRef = useRef();
    const isMountedRef = useRef(true);
    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (timeoutRef.current !== undefined) {
                clearTimeout(timeoutRef.current);
                timeoutRef.current = undefined;
            }
        };
    }, []);
    const debouncedCallback = useEvent(async (...args) => {
        if (isDebouncingRef.current) {
            return;
        }
        isDebouncingRef.current = true;
        setIsDebouncing(true);
        try {
            await callback(...args);
        }
        catch (e) {
            getLogger().error(e, { tags: { file: 'useButtonDebounce', function: 'debouncedCallback' } });
        }
        finally {
            if (timeoutRef.current !== undefined) {
                clearTimeout(timeoutRef.current);
            }
            timeoutRef.current = setTimeout(() => {
                timeoutRef.current = undefined;
                if (!isMountedRef.current) {
                    return;
                }
                isDebouncingRef.current = false;
                setIsDebouncing(false);
            }, debounceTimeMs);
        }
    });
    return [debouncedCallback, isDebouncing];
}
//# sourceMappingURL=useDebouncedCallback.js.map