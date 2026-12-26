/* Every `ms-wrong-*` name must be reported once, and nothing else. */

type Props<T> = { items: Map<string, T>; onPick: (item: T) => void };

export function Panel<T extends { id: string }>({ items, onPick, open, theme }: Props<T>) {
  const [current, setCurrent] = useState<string | null>(null);
  const ready = items.size > 0 && items.size < 9;

  return (
    <section className="ms-card" onClick={() => setCurrent(null)}>
      <button onClick={() => onPick(current)} className="ms-wrong-arrow">Pick</button>
      <button disabled={items.size > 3} className="ms-wrong-comparison">More</button>
      <button disabled={items.size <limit} className="ms-wrong-less">Fewer</button>
      <button
        onClick={() => {
          // Don't close on "}" or '>' here
          if (current) { onPick(`${current}>`); }
        }}
        className="ms-wrong-multiline"
      >
        Save
      </button>

      <p className={"ms-wrong-double"}>a</p>
      <p className={'ms-wrong-single'}>b</p>
      <p className={ `ms-wrong-template` }>c</p>

      <Card icon={<i className="ms-wrong-nested" />} className="ms-wrong-outer">
        Don't stop at this apostrophe
      </Card>
      <List render={(item) => <li className={'ms-wrong-callback'}>It's {item}</li>} className="ms-table" />
      <Menu.Item {...rest} style={{ color: 'red' }} className="ms-wrong-spread" />

      {/* <p className="ms-commented-out">not rendered</p> */}

      <p className={`ms-btn ms-${theme}`}>built</p>
      <p className={open ? 'ms-btn' : 'ms-wrong-choice'}>built</p>
      <p className={clsx('ms-btn', open && 'ms-wrong-call')}>built</p>
      <p className={'ms-btn ms-hidden-' + theme}>built</p>
      <p className={`ms-btn ms-hidden-${theme} ms-hidden${theme}`}>built</p>
      <button data-ms-tooltip="Close" aria-label={theme} className="ms-btn" onClick={() => {}} />
    </section>
  );
}

export function Between() { /* a comment opens the body */
  return <p className="ms-wrong-between">d</p>; /* and one closes it */ }
