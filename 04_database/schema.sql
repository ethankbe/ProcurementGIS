CREATE TABLE IF NOT EXISTS addresses (
  clean_address VARCHAR(500) NOT NULL,
  raw_address TEXT,
  lat DOUBLE, lon DOUBLE,
  geo_precision VARCHAR(20),
  PRIMARY KEY (clean_address),
  KEY idx_addr_geo (lat, lon)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS entities (
  entity_key VARCHAR(500) NOT NULL,
  name VARCHAR(300), city VARCHAR(150),
  region VARCHAR(100) NULL, province VARCHAR(150) NULL,
  clean_address VARCHAR(500) NULL,
  PRIMARY KEY (entity_key),
  KEY idx_ent_addr (clean_address),
  CONSTRAINT fk_entities_address
    FOREIGN KEY (clean_address) REFERENCES addresses(clean_address)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS contracts (
  bid_ref VARCHAR(40) NOT NULL,
  award_no VARCHAR(40) NOT NULL,
  entity_key VARCHAR(500) NULL,
  awardee VARCHAR(255),
  title TEXT, unit VARCHAR(500),
  classification VARCHAR(100), category VARCHAR(150),
  unspsc_code VARCHAR(16), unspsc_segment VARCHAR(160),
  abc DECIMAL(16,2),
  budget DECIMAL(16,2),
  published DATE, status VARCHAR(60),
  PRIMARY KEY (bid_ref, award_no),
  KEY idx_con_ent (entity_key),
  KEY idx_con_published (published),
  CONSTRAINT fk_contracts_entity
    FOREIGN KEY (entity_key) REFERENCES entities(entity_key)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS items (
  bid_ref VARCHAR(40) NOT NULL,
  award_no VARCHAR(40) NOT NULL,
  line_no INT NOT NULL,
  item_name VARCHAR(500),
  item_desc TEXT,
  quantity DECIMAL(18,4),
  uom VARCHAR(60),
  item_budget DECIMAL(18,2),
  PRIMARY KEY (bid_ref, award_no, line_no),
  KEY idx_item_bid (bid_ref),
  KEY idx_item_name (item_name(100)),
  CONSTRAINT fk_items_contract
    FOREIGN KEY (bid_ref, award_no) REFERENCES contracts(bid_ref, award_no)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SELECT c.bid_ref, c.award_no, c.title, c.abc, c.budget,
       e.name AS entity,
       i.line_no, i.item_name, i.item_desc, i.quantity, i.uom, i.item_budget
FROM items i
JOIN contracts c ON c.bid_ref = i.bid_ref AND c.award_no = i.award_no
JOIN entities e ON e.entity_key = c.entity_key
WHERE c.bid_ref = '49975';
