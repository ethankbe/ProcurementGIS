CREATE TABLE IF NOT EXISTS addresses (
  clean_address VARCHAR(500) NOT NULL,
  raw_address TEXT,
  lat DOUBLE, lon DOUBLE,
  geo_precision VARCHAR(20),
  PRIMARY KEY (clean_address),
  KEY idx_addr_geo (lat, lon)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS provinces (
  province VARCHAR(150) NOT NULL,
  region VARCHAR(100) NOT NULL,
  PRIMARY KEY (province)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS entities (
  entity_key VARCHAR(500) NOT NULL,
  name VARCHAR(300),
  city VARCHAR(150),
  province VARCHAR(150) NULL,
  clean_address VARCHAR(500) NULL,
  PRIMARY KEY (entity_key),
  KEY idx_ent_province (province),
  KEY idx_ent_addr (clean_address),
  CONSTRAINT fk_entities_province
    FOREIGN KEY (province) REFERENCES provinces(province)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_entities_address
    FOREIGN KEY (clean_address) REFERENCES addresses(clean_address)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS unspsc_codes (
  unspsc_code VARCHAR(16) NOT NULL,
  unspsc_segment VARCHAR(160) NOT NULL,
  PRIMARY KEY (unspsc_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
  category VARCHAR(150) NOT NULL,
  unspsc_code VARCHAR(16) NULL,
  PRIMARY KEY (category),
  KEY idx_cat_unspsc (unspsc_code),
  CONSTRAINT fk_categories_unspsc
    FOREIGN KEY (unspsc_code) REFERENCES unspsc_codes(unspsc_code)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS bids (
  bid_ref VARCHAR(40) NOT NULL,
  entity_key VARCHAR(500) NULL,
  title TEXT,
  unit VARCHAR(500),
  classification VARCHAR(100),
  category VARCHAR(150) NULL,
  abc DECIMAL(16,2),
  published DATE,
  status VARCHAR(60),
  PRIMARY KEY (bid_ref),
  KEY idx_bids_entity (entity_key),
  KEY idx_bids_category (category),
  KEY idx_bids_published (published),
  CONSTRAINT fk_bids_entity
    FOREIGN KEY (entity_key) REFERENCES entities(entity_key)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_bids_category
    FOREIGN KEY (category) REFERENCES categories(category)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS awards (
  bid_ref VARCHAR(40) NOT NULL,
  award_no VARCHAR(40) NOT NULL,
  awardee VARCHAR(255),
  budget DECIMAL(16,2),
  PRIMARY KEY (bid_ref, award_no),
  CONSTRAINT fk_awards_bid
    FOREIGN KEY (bid_ref) REFERENCES bids(bid_ref)
    ON UPDATE CASCADE ON DELETE CASCADE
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
  CONSTRAINT fk_items_award
    FOREIGN KEY (bid_ref, award_no) REFERENCES awards(bid_ref, award_no)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Example query (updated for 3NF schema)
SELECT a.bid_ref, a.award_no, b.title, b.abc, a.budget,
       e.name AS entity,
       i.line_no, i.item_name, i.item_desc, i.quantity, i.uom, i.item_budget
FROM items i
JOIN awards a   ON a.bid_ref = i.bid_ref AND a.award_no = i.award_no
JOIN bids b     ON b.bid_ref = a.bid_ref
LEFT JOIN entities e ON e.entity_key = b.entity_key
WHERE a.bid_ref = '49975';
