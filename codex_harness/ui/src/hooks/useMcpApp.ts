import { useCallback, useEffect, useRef, useState } from 'react';
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';
import { toFileUri } from '../utils/format';

export interface InitialToolPayload {
  view?: 'monitor' | 'packets' | 'dispatch';
  selected_session_id?: string | null;
  snapshot?: unknown;
  run_id?: string;
  session_id?: string;
}

export interface UseMcpAppResult {
  connected: boolean;
  hostTheme: 'light' | 'dark';
  canSendMessage: boolean;
  initialPayload: InitialToolPayload | null;
  connectionError: string | null;
  callServerTool: <T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
  ) => Promise<T>;
  openWorkspaceFile: (absolutePath: string) => Promise<boolean>;
  sendMessageToChat: (text: string) => Promise<boolean>;
}

const toggleAuxResponseSchema = z
  .object({
    isError: z.boolean().optional(),
  })
  .passthrough();

/**
 * 解析十六进制或 rgb(...) 背景色亮度，避免第三方主题插件注入浅色背景变量时
 * 宿主仍上报 theme="dark" 导致黑底黑字对比度错乱。
 */
function inferThemeFromBgColor(rawColor?: string): 'light' | 'dark' | null {
  if (!rawColor) return null;
  const trimmed = rawColor.trim().toLowerCase();
  let r: number | null = null;
  let g: number | null = null;
  let b: number | null = null;

  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
  } else {
    const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(trimmed);
    if (rgbMatch) {
      r = Number(rgbMatch[1]);
      g = Number(rgbMatch[2]);
      b = Number(rgbMatch[3]);
    }
  }

  if (r === null || g === null || b === null) return null;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.45 ? 'dark' : 'light';
}

type HostStyleVariables = Parameters<typeof applyHostStyleVariables>[0];

function applyResolvedHostTheme(
  reportedTheme: string | undefined,
  variables: HostStyleVariables | undefined,
  setHostTheme: (theme: 'light' | 'dark') => void,
): void {
  if (variables) {
    applyHostStyleVariables(variables);
  }
  const bgVar = (variables as Record<string, string | undefined> | undefined)?.[
    '--color-background-primary'
  ];
  const inferred = inferThemeFromBgColor(bgVar);
  const resolved: 'light' | 'dark' =
    inferred ?? (reportedTheme === 'dark' ? 'dark' : 'light');
  applyDocumentTheme(resolved);
  setHostTheme(resolved);
}

/**
 * 封装 @modelcontextprotocol/ext-apps 生命周期、宿主主题变量同步、
 * 服务端 app-only 工具调用及 Antigravity 侧边栏文件打开扩展。
 */
export function useMcpApp(): UseMcpAppResult {
  const appRef = useRef<App | null>(null);
  const [connected, setConnected] = useState(false);
  const [hostTheme, setHostTheme] = useState<'light' | 'dark'>('light');
  const [canSendMessage, setCanSendMessage] = useState(false);
  const [initialPayload, setInitialPayload] = useState<InitialToolPayload | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    const app = new App({ name: 'Codex Monitor', version: '1.0.0' }, {});
    appRef.current = app;

    // NOTE: 严格遵循 mcp-app-development 规范，先注册所有回调再调用 connect()
    app.ontoolinput = (params) => {
      const args = (params?.arguments ?? {}) as Record<string, unknown>;
      if (typeof args.session_id === 'string' || typeof args.view === 'string') {
        setInitialPayload((prev) => ({
          ...prev,
          view: (args.view as InitialToolPayload['view']) ?? prev?.view,
          selected_session_id:
            typeof args.session_id === 'string' ? args.session_id : prev?.selected_session_id,
        }));
      }
    };

    app.ontoolresult = (result) => {
      const sc = (result as { structuredContent?: InitialToolPayload })?.structuredContent;
      if (sc && typeof sc === 'object') {
        setInitialPayload(sc);
      }
    };

    app.onhostcontextchanged = (ctx) => {
      applyResolvedHostTheme(ctx?.theme, ctx?.styles?.variables, setHostTheme);
    };

    let active = true;
    app
      .connect()
      .then(() => {
        if (!active) return;
        const ctx = app.getHostContext();
        applyResolvedHostTheme(ctx?.theme, ctx?.styles?.variables, setHostTheme);
        const caps = app.getHostCapabilities() as Record<string, unknown> | undefined;
        setCanSendMessage(Boolean(caps && caps.message));
        setConnected(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message = err instanceof Error ? err.message : String(err);
        setConnectionError(message);
      });

    return () => {
      active = false;
    };
  }, []);

  const callServerTool = useCallback(
    async <T = Record<string, unknown>>(
      name: string,
      args: Record<string, unknown> = {},
    ): Promise<T> => {
      const app = appRef.current;
      if (!app) {
        throw new Error('MCP App 尚未初始化');
      }
      const res = await app.callServerTool({ name, arguments: args });
      const typed = res as {
        isError?: boolean;
        structuredContent?: T & { error?: string };
        content?: Array<{ type: string; text?: string }>;
      };
      if (typed.isError) {
        const errText =
          typed.structuredContent?.error ||
          typed.content?.map((c) => c.text).filter(Boolean).join('\n') ||
          `调用工具 ${name} 失败`;
        throw new Error(errText);
      }
      return (typed.structuredContent ?? {}) as T;
    },
    [],
  );

  const openWorkspaceFile = useCallback(async (absolutePath: string): Promise<boolean> => {
    const app = appRef.current;
    if (!app || !absolutePath) return false;
    try {
      const resp = await app.request(
        {
          method: 'com.google.antigravity/toggle-aux-pane',
          params: {
            tabType: 'fileView',
            uri: toFileUri(absolutePath),
          },
        },
        toggleAuxResponseSchema,
      );
      return !resp.isError;
    } catch {
      return false;
    }
  }, []);

  const sendMessageToChat = useCallback(async (text: string): Promise<boolean> => {
    const app = appRef.current;
    if (!app || !canSendMessage) return false;
    try {
      await app.sendMessage({
        role: 'user',
        content: [{ type: 'text', text }],
      });
      return true;
    } catch {
      return false;
    }
  }, [canSendMessage]);

  return {
    connected,
    hostTheme,
    canSendMessage,
    initialPayload,
    connectionError,
    callServerTool,
    openWorkspaceFile,
    sendMessageToChat,
  };
}
