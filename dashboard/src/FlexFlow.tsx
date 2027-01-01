// The canvas of B3-flex, with React Flow: the live map and the workshop put their boxes in it. Loaded only by them.
import { applyNodeChanges, Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node, type NodeChange } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";

export interface FlowBox {
  id: string;
  x: number;
  y: number;
  /** What is drawn inside, and how it looks: a class of flex.css. */
  view: ReactNode;
  look: string;
  /** For the small map. */
  color: string;
  label: string;
  selected?: boolean;
  /** The arrows go down, and not to the right. */
  down?: boolean;
  /** No arrow comes in, or goes out. */
  ends?: "start" | "end";
}
export interface FlowArrow {
  from: string;
  to: string;
  color?: string;
  moving?: boolean;
  faint?: boolean;
}
type BoxNode = Node<{ box: FlowBox }>;

function Box({ data: { box } }: { data: { box: FlowBox } }) {
  return (
    <div className={`fx-box ${box.look} ${box.selected ? "on" : ""}`}>
      {box.ends !== "start" && <Handle type="target" position={box.down ? Position.Top : Position.Left} isConnectable={false} />}
      {box.view}
      {box.ends !== "end" && <Handle type="source" position={box.down ? Position.Bottom : Position.Right} isConnectable={false} />}
    </div>
  );
}
const TYPES = { box: Box };
const read = (key?: string): Record<string, { x: number; y: number }> => {
  try {
    return (key && (JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, { x: number; y: number }>)) || {};
  } catch {
    return {};
  }
};

function Canvas({ boxes, arrows, keep, onPick, onDropPiece, label }: Props) {
  const flow = useReactFlow();
  const [nodes, setNodes] = useState<BoxNode[]>([]);
  const shape = boxes.map((b) => b.id).join(" ");
  const [again, setAgain] = useState(0);
  const [wide, setWide] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWide(Math.round(e!.contentRect.width)));
    watch.observe(stage.current!);
    return () => watch.disconnect();
  }, []);

  // New numbers do not move what the owner has moved, nor lose what the library measured.
  useEffect(() => {
    const kept = read(keep);
    setNodes((old) => {
      const by = new Map(old.map((n) => [n.id, n]));
      return boxes.map((b): BoxNode => {
        const was = by.get(b.id);
        return { ...was, id: b.id, type: "box", position: keep ? kept[b.id] ?? { x: b.x, y: b.y } : { x: b.x, y: b.y }, data: { box: b }, ariaLabel: b.label, draggable: Boolean(keep) };
      });
    });
  }, [boxes, keep, again]);
  useEffect(() => {
    const t = setTimeout(() => void flow.fitView({ padding: 0.08, duration: 250, maxZoom: 1.1 }), 80);
    return () => clearTimeout(t);
  }, [shape, again, wide, flow]);

  const onNodesChange = useCallback((c: NodeChange<BoxNode>[]) => setNodes((n) => applyNodeChanges(c, n)), []);
  const edges: Edge[] = arrows.map((a) => ({ id: `${a.from}>${a.to}`, source: a.from, target: a.to, animated: a.moving, style: { stroke: a.color ?? "var(--axis)", strokeWidth: a.moving ? 2.5 : 1.5, opacity: a.faint ? 0.35 : 0.9 } }));
  const over = (e: DragEvent) => {
    if (!onDropPiece) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  return (
    <div
      ref={stage}
      className="hg-stage fx-stage"
      role="group"
      aria-label={label}
      onDragOver={over}
      onDrop={(e) => {
        const id = e.dataTransfer.getData("text/x-peca");
        if (onDropPiece && id) [e.preventDefault(), onDropPiece(id)];
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={TYPES}
        onNodesChange={onNodesChange}
        onNodeClick={(_, n) => onPick(n.id)}
        onPaneClick={() => onPick(null)}
        onNodeDragStop={(_, n) => {
          if (keep) localStorage.setItem(keep, JSON.stringify({ ...read(keep), [n.id]: n.position }));
        }}
        nodesConnectable={false}
        deleteKeyCode={null}
        zoomOnScroll={false}
        preventScrolling={false}
        minZoom={0.2}
        maxZoom={2}
        colorMode="dark"
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
        <Controls showInteractive={false} />
        {keep && <MiniMap pannable zoomable nodeColor={(n) => (n as BoxNode).data.box.color} maskColor="rgba(10,10,16,.7)" />}
      </ReactFlow>
      {keep && (
        <button
          className="pbtn ghost small fx-tidy"
          onClick={() => {
            localStorage.removeItem(keep);
            setAgain((x) => x + 1);
          }}
        >
          Arrumar
        </button>
      )}
    </div>
  );
}

interface Props {
  /** The same list while nothing changed. */
  boxes: FlowBox[];
  arrows: FlowArrow[];
  /** Where the places that the owner gave are kept. Without it the boxes do not move, and there is no small map. */
  keep?: string;
  onPick(id: string | null): void;
  onDropPiece?(id: string): void;
  label: string;
}
export default function FlexFlow(p: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...p} />
    </ReactFlowProvider>
  );
}
