import { createRoot } from "react-dom/client";
import { useState } from "react";
import {
  AutoTable,
  AutoSelect,
  AutoDialog,
} from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

function Consumer() {
  const [open, setOpen] = useState(false);
  const [clicks, setClicks] = useState(0);
  return (
    <main>
      <AutoSelect
        multiple
        aria-label="Algorithm"
        options={[{ value: 1, label: "First" }]}
        defaultValue={[1]}
      />
      <output>{clicks}</output>
      <AutoTable
        id="alignment"
        rowKey="id"
        selection={false}
        pagination={false}
        recordCount="407 total"
        persistence={false}
        onRowClick={() => setClicks((c) => c + 1)}
        classNames={{ cell: "consumer-cell" }}
        styles={{ toolbar: { paddingTop: 13 } }}
        data={[{ id: 407, count: 5, amount: "300,000.00", control: "Open" }]}
        columns={[
          {
            key: "id",
            label: "ID",
            width: 60,
            align: "center",
            sortable: false,
          },
          { key: "count", label: "样本", width: 160, align: "center" },
          {
            key: "amount",
            label: "Amount",
            align: "right",
            render: (v) => (
              <>
                <span>$</span>
                <span>{v}</span>
              </>
            ),
          },
          {
            key: "control",
            render: () => (
              <button className="host-control" onClick={() => setOpen(true)}>
                Open
              </button>
            ),
          },
        ]}
      />
      <div id="sizing" style={{ width: 640 }}>
        <AutoTable
          id="sizing"
          rowKey="id"
          columnSizing="content"
          selection={false}
          pagination={false}
          recordCount={false}
          persistence={false}
          toolbarActions={false}
          reorderableColumns={false}
          data={[
            {
              id: 1,
              amount: "123,456,789.01",
              text: "A long description with ordinary words for wrapping",
            },
          ]}
          columns={[
            { key: "id", width: 64, pin: "left" },
            { key: "amount", nowrap: true, pin: "left" },
            { key: "text", minWidth: 100 },
          ]}
        />
      </div>
      <AutoDialog
        title="Resolution"
        open={open}
        onOpenChange={setOpen}
        content={<button className="host-control">720p</button>}
      />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Consumer />);
